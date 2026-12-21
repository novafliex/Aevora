//! P0 — Native glass clock prototype.
//!
//! Standalone Win32 + Direct2D + DirectWrite window. Minute-aligned redraw timer;
//! optional seconds mode; Per-Monitor V2 DPI awareness; click-through layered card.
//! Does not read or write Aevora settings and is never installed.
//! `--snapshot <file.bmp>` renders the card off-screen and exits.

#![windows_subsystem = "windows"]

use std::cell::RefCell;

use aevora_native_lab::*;
use windows::core::*;
use windows::Win32::Foundation::*;
use windows::Win32::Graphics::Direct2D::*;
use windows::Win32::Graphics::DirectWrite::*;
use windows::Win32::Graphics::Gdi::{BeginPaint, EndPaint, InvalidateRect, PAINTSTRUCT};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::WindowsAndMessaging::*;

const TIMER_ID: usize = 1;
const TIMER_EXIT_ID: usize = 2;
const CLASS_NAME: &str = "AevoraNativeClockLab";

struct ClockState {
    factory: ID2D1Factory,
    target: Option<ID2D1HwndRenderTarget>,
    time_format: IDWriteTextFormat,
    date_format: IDWriteTextFormat,
    second_format: IDWriteTextFormat,
    show_seconds: bool,
}

thread_local! {
    static STATE: RefCell<Option<ClockState>> = const { RefCell::new(None) };
}

fn schedule_next_tick(hwnd: HWND, show_seconds: bool) {
    let parts = local_parts();
    let ms = parts.ms_to_next_tick(show_seconds);
    unsafe {
        let _ = SetTimer(Some(hwnd), TIMER_ID, ms, None);
    }
}

fn draw_scene(rt: &ID2D1RenderTarget, w: f32, h: f32, s: f32, state: &ClockState) {
    let (Ok(card), Ok(border), Ok(white), Ok(muted), Ok(accent)) = (unsafe {
        (
            rt.CreateSolidColorBrush(&color(0.075, 0.085, 0.105, 1.0), None),
            rt.CreateSolidColorBrush(&color(1.0, 1.0, 1.0, 0.14), None),
            rt.CreateSolidColorBrush(&color(0.96, 0.96, 0.97, 1.0), None),
            rt.CreateSolidColorBrush(&color(0.82, 0.85, 0.90, 0.92), None),
            rt.CreateSolidColorBrush(&color(0.96, 0.29, 0.33, 1.0), None),
        )
    }) else {
        return;
    };

    unsafe {
        // Pure black is the layered color key (transparent corners).
        rt.Clear(Some(&color(0.0, 0.0, 0.0, 1.0)));
        let inset = 0.75 * s;
        let card_rect = rect(inset, inset, w - inset, h - inset);
        fill_rounded(rt, card_rect, 24.0 * s, &card);
        stroke_rounded(rt, card_rect, 24.0 * s, 1.0 * s, &border);

        let parts = local_parts();
        let time_text = parts.time_text(state.show_seconds);
        let time_rect = rect(28.0 * s, 16.0 * s, w - 20.0 * s, 106.0 * s);
        let time_fmt = if state.show_seconds { &state.second_format } else { &state.time_format };
        draw_text(rt, &time_text, time_fmt, time_rect, &white);

        // Red accent bar + date line, matching the classic desktop clock rhythm.
        let bar = rect(28.0 * s, 116.0 * s, 31.0 * s, 136.0 * s);
        fill_rect(rt, bar, &accent);
        let date_rect = rect(42.0 * s, 112.0 * s, w - 20.0 * s, 140.0 * s);
        draw_text(rt, &parts.date_text(), &state.date_format, date_rect, &muted);
    }
}

fn paint(hwnd: HWND) {
    let s = dpi_scale(hwnd);
    unsafe {
        let mut ps = PAINTSTRUCT::default();
        let _ = BeginPaint(hwnd, &mut ps);
        let _ = EndPaint(hwnd, &ps);
    }
    let mut client_rc = RECT::default();
    unsafe { let _ = GetClientRect(hwnd, &mut client_rc); }
    let width = (client_rc.right - client_rc.left).max(1) as f32;
    let height = (client_rc.bottom - client_rc.top).max(1) as f32;

    STATE.with(|cell| {
        let mut borrowed = cell.borrow_mut();
        let Some(state) = borrowed.as_mut() else { return; };

        if state.target.is_none() {
            match create_hwnd_target(&state.factory, hwnd, width as u32, height as u32) {
                Ok(target) => state.target = Some(target),
                Err(_) => return,
            }
        }
        let Some(target) = state.target.take() else { return; };
        unsafe {
            target.BeginDraw();
            draw_scene(&target, width, height, s, state);
            match target.EndDraw(None, None) {
                Ok(()) => state.target = Some(target),
                Err(e) => {
                    if e.code() != D2DERR_RECREATE_TARGET {
                        state.target = Some(target);
                    } else {
                        let _ = InvalidateRect(Some(hwnd), None, false);
                    }
                }
            }
        }
    });
}

unsafe extern "system" fn wnd_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    match msg {
        WM_NCHITTEST => LRESULT(HTTRANSPARENT as isize),
        WM_ERASEBKGND => LRESULT(1),
        WM_PAINT => {
            paint(hwnd);
            LRESULT(0)
        }
        WM_TIMER => {
            if wparam.0 == TIMER_EXIT_ID {
                unsafe { let _ = DestroyWindow(hwnd); }
                return LRESULT(0);
            }
            let _ = InvalidateRect(Some(hwnd), None, false);
            let show_seconds = STATE.with(|cell| cell.borrow().as_ref().map(|s| s.show_seconds).unwrap_or(false));
            schedule_next_tick(hwnd, show_seconds);
            LRESULT(0)
        }
        WM_DPICHANGED => {
            let suggested = lparam.0 as *const RECT;
            if !suggested.is_null() {
                let r = *suggested;
                unsafe {
                    let _ = SetWindowPos(
                        hwnd,
                        None,
                        r.left,
                        r.top,
                        r.right - r.left,
                        r.bottom - r.top,
                        SWP_NOACTIVATE | SWP_NOZORDER,
                    );
                }
            }
            STATE.with(|cell| {
                if let Some(state) = cell.borrow_mut().as_mut() {
                    state.target = None;
                }
            });
            let _ = InvalidateRect(Some(hwnd), None, false);
            LRESULT(0)
        }
        WM_DISPLAYCHANGE => {
            let _ = InvalidateRect(Some(hwnd), None, false);
            LRESULT(0)
        }
        WM_CLOSE => {
            unsafe { let _ = DestroyWindow(hwnd); }
            LRESULT(0)
        }
        WM_DESTROY => {
            unsafe {
                let _ = KillTimer(Some(hwnd), TIMER_ID);
                let _ = KillTimer(Some(hwnd), TIMER_EXIT_ID);
                PostQuitMessage(0);
            }
            LRESULT(0)
        }
        _ => unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) },
    }
}

struct Args {
    x: i32,
    y: i32,
    show_seconds: bool,
    alpha: u8,
    exit_after: Option<u64>,
    snapshot: Option<String>,
}

fn parse_args() -> Args {
    let s = system_scale();
    let mut args = Args {
        x: (110.0 * s).round() as i32,
        y: (125.0 * s).round() as i32,
        show_seconds: false,
        alpha: 238,
        exit_after: None,
        snapshot: arg_value("--snapshot"),
    };
    let raw: Vec<String> = std::env::args().skip(1).collect();
    let mut i = 0;
    while i < raw.len() {
        match raw[i].as_str() {
            "--x" => { if let Some(v) = raw.get(i + 1).and_then(|v| v.parse().ok()) { args.x = v; i += 1; } }
            "--y" => { if let Some(v) = raw.get(i + 1).and_then(|v| v.parse().ok()) { args.y = v; i += 1; } }
            "--alpha" => { if let Some(v) = raw.get(i + 1).and_then(|v| v.parse::<u8>().ok()) { args.alpha = v.clamp(64, 255); i += 1; } }
            "--seconds" => args.show_seconds = true,
            "--exit-after" => { if let Some(v) = raw.get(i + 1).and_then(|v| v.parse().ok()) { args.exit_after = Some(v); i += 1; } }
            "--snapshot" => { i += 1; }
            _ => {}
        }
        i += 1;
    }
    args
}

fn layout_size(s: f32) -> (i32, i32) {
    ((360.0 * s).round() as i32, (150.0 * s).round() as i32)
}

fn run() -> Result<()> {
    enable_dpi_awareness();
    let args = parse_args();
    let s = system_scale();
    let (width, height) = layout_size(s);

    let factory = create_d2d_factory()?;
    let dwrite = create_dwrite_factory()?;
    let time_format = create_text_format(&dwrite, "Segoe UI", 68.0 * s, DWRITE_FONT_WEIGHT_LIGHT, DWRITE_TEXT_ALIGNMENT_LEADING)?;
    let date_format = create_text_format(&dwrite, "Segoe UI", 15.5 * s, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_LEADING)?;
    let second_format = create_text_format(&dwrite, "Segoe UI", 54.0 * s, DWRITE_FONT_WEIGHT_LIGHT, DWRITE_TEXT_ALIGNMENT_LEADING)?;

    if let Some(path) = &args.snapshot {
        let state = ClockState {
            factory: factory.clone(),
            target: None,
            time_format,
            date_format,
            second_format,
            show_seconds: args.show_seconds,
        };
        let snap_factory = factory.clone();
        snapshot_bmp(&snap_factory, path, width as u32, height as u32, |rt| {
            draw_scene(rt, width as f32, height as f32, s, &state);
        })?;
        return Ok(());
    }

    STATE.with(|cell| {
        *cell.borrow_mut() = Some(ClockState {
            factory,
            target: None,
            time_format,
            date_format,
            second_format,
            show_seconds: args.show_seconds,
        });
    });

    unsafe {
        let hinstance = HINSTANCE(GetModuleHandleW(None)?.0);
        let class_name = wide(CLASS_NAME);
        let wc = WNDCLASSW {
            style: CS_HREDRAW | CS_VREDRAW,
            lpfnWndProc: Some(wnd_proc),
            hInstance: hinstance,
            lpszClassName: PCWSTR(class_name.as_ptr()),
            ..Default::default()
        };
        RegisterClassW(&wc);
        let title = wide("Aevora Native Clock (Lab)");
        let hwnd = CreateWindowExW(
            WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TOPMOST | WS_EX_TRANSPARENT,
            PCWSTR(class_name.as_ptr()),
            PCWSTR(title.as_ptr()),
            WS_POPUP,
            args.x,
            args.y,
            width,
            height,
            None,
            None,
            Some(hinstance),
            None,
        )?;
        setup_layered(hwnd, args.alpha);
        let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
        let _ = InvalidateRect(Some(hwnd), None, false);
        schedule_next_tick(hwnd, args.show_seconds);
        if let Some(secs) = args.exit_after {
            let _ = SetTimer(Some(hwnd), TIMER_EXIT_ID, (secs.saturating_mul(1000)).max(50) as u32, None);
        }

        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    }
    Ok(())
}

fn main() {
    if let Err(e) = run() {
        unsafe {
            let _ = MessageBoxW(
                None,
                &HSTRING::from(format!("native-clock failed: {e:?}")),
                w!("Aevora Native Lab"),
                MB_OK | MB_ICONERROR,
            );
        }
    }
}
