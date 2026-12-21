//! P1 — Native tooltip / simple menu surface prototype.
//!
//! A standalone Win32 + Direct2D + DirectWrite tooltip card. Strictly event-driven:
//! no timers while hidden, no hooks, no polling. All rendering resources (D2D
//! factory, DirectWrite formats, brush target) are created lazily on the first
//! visible paint, so `--hidden` measures the dormant cost. Ctrl+Alt+T toggles the
//! card through RegisterHotKey. `--snapshot <file.bmp>` renders off-screen.

#![windows_subsystem = "windows"]

use std::cell::RefCell;

use aevora_native_lab::*;
use windows::core::*;
use windows::Win32::Foundation::*;
use windows::Win32::Graphics::Direct2D::*;
use windows::Win32::Graphics::DirectWrite::*;
use windows::Win32::Graphics::Gdi::{BeginPaint, EndPaint, InvalidateRect, PAINTSTRUCT};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::Input::KeyboardAndMouse::*;
use windows::Win32::UI::WindowsAndMessaging::*;

const CLASS_NAME: &str = "AevoraNativeTooltipLab";
const HOTKEY_ID: i32 = 0x4156;
const TIMER_EXIT_ID: usize = 9;

struct TipState {
    factory: Option<ID2D1Factory>,
    target: Option<ID2D1HwndRenderTarget>,
    title_format: Option<IDWriteTextFormat>,
    body_format: Option<IDWriteTextFormat>,
    glyph_format: Option<IDWriteTextFormat>,
    visible: bool,
}

thread_local! {
    static STATE: RefCell<Option<TipState>> = const { RefCell::new(None) };
}

fn draw_scene(
    rt: &ID2D1RenderTarget,
    w: f32,
    h: f32,
    s: f32,
    title: &IDWriteTextFormat,
    body: &IDWriteTextFormat,
    glyph: &IDWriteTextFormat,
) {
    let (Ok(card), Ok(border), Ok(white), Ok(muted), Ok(accent)) = (unsafe {
        (
            rt.CreateSolidColorBrush(&color(0.075, 0.085, 0.105, 1.0), None),
            rt.CreateSolidColorBrush(&color(1.0, 1.0, 1.0, 0.15), None),
            rt.CreateSolidColorBrush(&color(0.96, 0.96, 0.97, 1.0), None),
            rt.CreateSolidColorBrush(&color(0.76, 0.80, 0.86, 0.95), None),
            rt.CreateSolidColorBrush(&color(0.96, 0.29, 0.33, 1.0), None),
        )
    }) else {
        return;
    };

    unsafe {
        rt.Clear(Some(&color(0.0, 0.0, 0.0, 1.0)));
        let inset = 0.75;
        let card_rect = rect(inset, inset, w - inset, h - inset);
        fill_rounded(rt, card_rect, 14.0 * s, &card);
        stroke_rounded(rt, card_rect, 14.0 * s, 1.0 * s, &border);

        let glyph_rect = rect(14.0 * s, 14.0 * s, 40.0 * s, 40.0 * s);
        fill_rounded(rt, glyph_rect, 8.0 * s, &accent);
        draw_text(rt, "A", glyph, glyph_rect, &white);

        let title_rect = rect(52.0 * s, 9.0 * s, w - 14.0 * s, 31.0 * s);
        draw_text(rt, "Aevora Native Tooltip", title, title_rect, &white);
        let body_rect = rect(52.0 * s, 29.0 * s, w - 14.0 * s, 50.0 * s);
        draw_text(rt, "Win32 · Direct2D · DirectWrite · no WebView2", body, body_rect, &muted);
    }
}

fn ensure_resources(state: &mut TipState, s: f32) -> bool {
    if state.factory.is_none() {
        let Ok(factory) = create_d2d_factory() else { return false; };
        let Ok(dwrite) = create_dwrite_factory() else { return false; };
        let Ok(title) = create_text_format(&dwrite, "Segoe UI", 14.0 * s, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_LEADING) else { return false; };
        let Ok(body) = create_text_format(&dwrite, "Segoe UI", 11.5 * s, DWRITE_FONT_WEIGHT_REGULAR, DWRITE_TEXT_ALIGNMENT_LEADING) else { return false; };
        let Ok(glyph) = create_text_format(&dwrite, "Segoe UI", 13.0 * s, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_CENTER) else { return false; };
        state.factory = Some(factory);
        state.title_format = Some(title);
        state.body_format = Some(body);
        state.glyph_format = Some(glyph);
    }
    state.title_format.is_some()
}

fn paint(hwnd: HWND) {
    let s = dpi_scale(hwnd);
    unsafe {
        let mut ps = PAINTSTRUCT::default();
        let _ = BeginPaint(hwnd, &mut ps);
        let _ = EndPaint(hwnd, &ps);
    }
    let mut rc = RECT::default();
    unsafe { let _ = GetClientRect(hwnd, &mut rc); }
    let w = (rc.right - rc.left).max(1) as f32;
    let h = (rc.bottom - rc.top).max(1) as f32;

    STATE.with(|cell| {
        let mut borrowed = cell.borrow_mut();
        let Some(state) = borrowed.as_mut() else { return; };
        // A hidden tooltip must not initialize Direct2D/DirectWrite resources.
        if !state.visible {
            return;
        }
        if !ensure_resources(state, s) {
            return;
        }
        if state.target.is_none() {
            let factory = state.factory.as_ref().unwrap().clone();
            if let Ok(t) = create_hwnd_target(&factory, hwnd, w as u32, h as u32) {
                state.target = Some(t);
            }
        }
        // Clone the cheap COM references so drawing does not borrow `state` immutably
        // across a mutable target reset.
        let (Some(target), Some(title), Some(body), Some(glyph)) = (
            state.target.clone(),
            state.title_format.clone(),
            state.body_format.clone(),
            state.glyph_format.clone(),
        ) else {
            return;
        };
        unsafe {
            target.BeginDraw();
            draw_scene(&target, w, h, s, &title, &body, &glyph);
            if let Err(e) = target.EndDraw(None, None) {
                if e.code() == D2DERR_RECREATE_TARGET {
                    state.target = None;
                    let _ = InvalidateRect(Some(hwnd), None, false);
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
        WM_HOTKEY => {
            if wparam.0 == HOTKEY_ID as usize {
                STATE.with(|cell| {
                    if let Some(state) = cell.borrow_mut().as_mut() {
                        state.visible = !state.visible;
                        if state.visible {
                            let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
                            let _ = InvalidateRect(Some(hwnd), None, false);
                        } else {
                            // Release GPU/brush target while hidden; formats stay tiny/reusable.
                            state.target = None;
                            let _ = ShowWindow(hwnd, SW_HIDE);
                        }
                    }
                });
            }
            LRESULT(0)
        }
        WM_TIMER => {
            if wparam.0 == TIMER_EXIT_ID {
                unsafe { let _ = DestroyWindow(hwnd); }
            }
            LRESULT(0)
        }
        WM_DPICHANGED => {
            STATE.with(|cell| {
                if let Some(state) = cell.borrow_mut().as_mut() {
                    state.target = None;
                    state.factory = None;
                    state.title_format = None;
                    state.body_format = None;
                    state.glyph_format = None;
                }
            });
            let _ = InvalidateRect(Some(hwnd), None, false);
            LRESULT(0)
        }
        WM_CLOSE => {
            unsafe { let _ = DestroyWindow(hwnd); }
            LRESULT(0)
        }
        WM_DESTROY => {
            unsafe {
                let _ = UnregisterHotKey(Some(hwnd), HOTKEY_ID);
                let _ = KillTimer(Some(hwnd), TIMER_EXIT_ID);
                PostQuitMessage(0);
            }
            STATE.with(|cell| *cell.borrow_mut() = None);
            LRESULT(0)
        }
        _ => unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) },
    }
}

struct Args {
    x: i32,
    y: i32,
    visible: bool,
    alpha: u8,
    exit_after: Option<u64>,
    hotkey: bool,
    snapshot: Option<String>,
}

fn parse_args() -> Args {
    let s = system_scale();
    let mut a = Args {
        x: (1180.0 * s).round() as i32,
        y: (520.0 * s).round() as i32,
        visible: true,
        alpha: 240,
        exit_after: None,
        hotkey: true,
        snapshot: arg_value("--snapshot"),
    };
    let raw: Vec<String> = std::env::args().skip(1).collect();
    let mut i = 0;
    while i < raw.len() {
        match raw[i].as_str() {
            "--x" => { if let Some(v) = raw.get(i + 1).and_then(|v| v.parse().ok()) { a.x = v; i += 1; } }
            "--y" => { if let Some(v) = raw.get(i + 1).and_then(|v| v.parse().ok()) { a.y = v; i += 1; } }
            "--alpha" => { if let Some(v) = raw.get(i + 1).and_then(|v| v.parse::<u8>().ok()) { a.alpha = v.clamp(64, 255); i += 1; } }
            "--hidden" => a.visible = false,
            "--no-hotkey" => a.hotkey = false,
            "--exit-after" => { if let Some(v) = raw.get(i + 1).and_then(|v| v.parse().ok()) { a.exit_after = Some(v); i += 1; } }
            "--snapshot" => { i += 1; }
            _ => {}
        }
        i += 1;
    }
    a
}

fn run() -> Result<()> {
    enable_dpi_awareness();
    let args = parse_args();
    let s = system_scale();
    let width = (340.0 * s).round() as i32;
    let height = (60.0 * s).round() as i32;

    if let Some(path) = &args.snapshot {
        let factory = create_d2d_factory()?;
        let dwrite = create_dwrite_factory()?;
        let title = create_text_format(&dwrite, "Segoe UI", 14.0 * s, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_LEADING)?;
        let body = create_text_format(&dwrite, "Segoe UI", 11.5 * s, DWRITE_FONT_WEIGHT_REGULAR, DWRITE_TEXT_ALIGNMENT_LEADING)?;
        let glyph = create_text_format(&dwrite, "Segoe UI", 13.0 * s, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_CENTER)?;
        snapshot_bmp(&factory, path, width as u32, height as u32, |rt| {
            draw_scene(rt, width as f32, height as f32, s, &title, &body, &glyph);
        })?;
        return Ok(());
    }

    STATE.with(|cell| {
        *cell.borrow_mut() = Some(TipState {
            factory: None,
            target: None,
            title_format: None,
            body_format: None,
            glyph_format: None,
            visible: args.visible,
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
        let title = wide("Aevora Native Tooltip (Lab)");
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
        if args.hotkey {
            let _ = RegisterHotKey(Some(hwnd), HOTKEY_ID, MOD_CONTROL | MOD_ALT | MOD_NOREPEAT, 'T' as u32);
        }
        if args.visible {
            let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
            let _ = InvalidateRect(Some(hwnd), None, false);
        }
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
                &HSTRING::from(format!("native-tooltip failed: {e:?}")),
                w!("Aevora Native Lab"),
                MB_OK | MB_ICONERROR,
            );
        }
    }
}
