//! Phase 5 feasibility probe — single shared native host hosting P0+P1+P2 scenes.
//!
//! One process, one D2D factory, one DirectWrite factory, one HWND render target,
//! shared text formats and icon cache. This prototype exists to measure whether the
//! ~35–40 MB fixed D2D/DWrite cost observed in standalone P0/P1/P2 processes is
//! amortized when multiple native components share one host. It is not deployed.

#![windows_subsystem = "windows"]

use std::cell::RefCell;

use aevora_native_lab::*;
use windows::core::*;
use windows_numerics::Vector2;
use windows::Win32::Foundation::*;
use windows::Win32::Graphics::Direct2D::*;
use windows::Win32::Graphics::DirectWrite::*;
use windows::Win32::Graphics::Gdi::{BeginPaint, EndPaint, InvalidateRect, PAINTSTRUCT};
use windows::Win32::System::Diagnostics::ToolHelp::*;
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::UI::WindowsAndMessaging::*;

const CLASS_NAME: &str = "AevoraNativeSharedHostLab";
const TIMER_ID: usize = 1;
const TIMER_EXIT_ID: usize = 2;

const LOGICAL_W: f32 = 748.0;
const LOGICAL_H: f32 = 270.0;
const DOCK_LEFT: f32 = 16.0;
const DOCK_TOP: f32 = 190.0;
const DOCK_RIGHT: f32 = 540.0;
const DOCK_BOTTOM: f32 = 254.0;
const ITEM_SIZE: f32 = 38.0;
const ITEM_SLOT: f32 = 50.0;
const MAX_VISIBLE: usize = 10;

struct SharedItem {
    name: String,
    raw: Option<(u32, u32, Vec<u8>)>,
    bitmap: Option<ID2D1Bitmap>,
    active: bool,
}

struct SharedState {
    factory: ID2D1Factory,
    target: Option<ID2D1HwndRenderTarget>,
    time_format: IDWriteTextFormat,
    date_format: IDWriteTextFormat,
    title_format: IDWriteTextFormat,
    body_format: IDWriteTextFormat,
    glyph_format: IDWriteTextFormat,
    dock_fallback_format: IDWriteTextFormat,
    items: Vec<SharedItem>,
}

thread_local! {
    static STATE: RefCell<Option<SharedState>> = const { RefCell::new(None) };
}

fn schedule_next_tick(hwnd: HWND) {
    let ms = local_parts().ms_to_next_tick(false);
    unsafe {
        let _ = SetTimer(Some(hwnd), TIMER_ID, ms, None);
    }
}

fn dock_specs() -> Vec<(String, String, String)> {
    let up = std::env::var("APPDATA").unwrap_or_default();
    let pinned = format!("{up}\\Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\TaskBar");
    let start = format!("{up}\\Microsoft\\Windows\\Start Menu\\Programs");
    vec![
        ("File Explorer".into(), format!("{pinned}\\File Explorer.lnk"), "explorer.exe".into()),
        ("Google Chrome".into(), r"C:\Program Files\Google\Chrome\Application\chrome.exe".into(), "chrome.exe".into()),
        ("Weixin".into(), r"C:\Program Files\Tencent\Weixin\Weixin.exe".into(), "weixin.exe".into()),
        ("Agent2API".into(), r"C:\ProgramData\Microsoft\Windows\Start Menu\Programs\Agent2API.lnk".into(), "agent2api.exe".into()),
        ("UU远程".into(), format!("{start}\\UU远程.lnk"), "gameviewer.exe".into()),
        ("Notepad".into(), r"C:\Windows\System32\notepad.exe".into(), "notepad.exe".into()),
        ("Paint".into(), r"C:\Windows\System32\mspaint.exe".into(), "mspaint.exe".into()),
        ("Calculator".into(), r"C:\Windows\System32\calc.exe".into(), "calculatorapp.exe".into()),
        ("Terminal".into(), format!("{}\\Microsoft\\WindowsApps\\wt.exe", std::env::var("LOCALAPPDATA").unwrap_or_default()), "windowsterminal.exe".into()),
        ("Command Prompt".into(), r"C:\Windows\System32\cmd.exe".into(), "cmd.exe".into()),
        ("PowerShell".into(), r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe".into(), "powershell.exe".into()),
        ("Task Manager".into(), r"C:\Windows\System32\Taskmgr.exe".into(), "taskmgr.exe".into()),
    ]
}

fn running_processes() -> Vec<String> {
    let mut names = Vec::new();
    unsafe {
        if let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) {
            let mut entry = PROCESSENTRY32W {
                dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
                ..Default::default()
            };
            if Process32FirstW(snap, &mut entry).is_ok() {
                loop {
                    let len = entry.szExeFile.iter().position(|&c| c == 0).unwrap_or(entry.szExeFile.len());
                    names.push(String::from_utf16_lossy(&entry.szExeFile[..len]).to_lowercase());
                    if Process32NextW(snap, &mut entry).is_err() { break; }
                }
            }
            let _ = CloseHandle(snap);
        }
    }
    names
}

fn draw_scene(rt: &ID2D1RenderTarget, w: f32, h: f32, s: f32, state: &mut SharedState) {
    for item in state.items.iter_mut() {
        if item.bitmap.is_none() {
            if let Some((iw, ih, raw)) = &item.raw {
                item.bitmap = create_bitmap_from_bgra(rt, *iw, *ih, raw).ok();
            }
        }
    }

    let brushes = unsafe {
        (
            rt.CreateSolidColorBrush(&color(0.075, 0.085, 0.105, 1.0), None),
            rt.CreateSolidColorBrush(&color(1.0, 1.0, 1.0, 0.14), None),
            rt.CreateSolidColorBrush(&color(0.96, 0.96, 0.97, 1.0), None),
            rt.CreateSolidColorBrush(&color(0.82, 0.85, 0.90, 0.92), None),
            rt.CreateSolidColorBrush(&color(0.96, 0.29, 0.33, 1.0), None),
            rt.CreateSolidColorBrush(&color(0.76, 0.80, 0.86, 0.95), None),
            rt.CreateSolidColorBrush(&color(0.35, 0.66, 1.0, 1.0), None),
            rt.CreateSolidColorBrush(&color(0.20, 0.23, 0.29, 1.0), None),
        )
    };
    let (Ok(card), Ok(border), Ok(white), Ok(muted), Ok(accent), Ok(muted2), Ok(active_dot), Ok(fallback_bg)) = brushes else {
        return;
    };
    let dim_dot = unsafe { rt.CreateSolidColorBrush(&color(1.0, 1.0, 1.0, 0.26), None).ok() };

    unsafe {
        rt.Clear(Some(&color(0.0, 0.0, 0.0, 1.0)));
        let _ = (w, h);

        // --- P0 clock card (16,16)-(376,166) ---
        let clock_rect = rect(16.0 * s, 16.0 * s, 376.0 * s, 166.0 * s);
        fill_rounded(rt, clock_rect, 24.0 * s, &card);
        stroke_rounded(rt, clock_rect, 24.0 * s, 1.0 * s, &border);
        let parts = local_parts();
        draw_text(rt, &parts.time_text(false), &state.time_format, rect(44.0 * s, 32.0 * s, 356.0 * s, 122.0 * s), &white);
        fill_rect(rt, rect(44.0 * s, 132.0 * s, 47.0 * s, 152.0 * s), &accent);
        draw_text(rt, &parts.date_text(), &state.date_format, rect(58.0 * s, 128.0 * s, 366.0 * s, 156.0 * s), &muted);

        // --- P1 tooltip card (392,16)-(732,76) ---
        let tip_rect = rect(392.0 * s, 16.0 * s, 732.0 * s, 76.0 * s);
        fill_rounded(rt, tip_rect, 14.0 * s, &card);
        stroke_rounded(rt, tip_rect, 14.0 * s, 1.0 * s, &border);
        let glyph_rect = rect(406.0 * s, 30.0 * s, 432.0 * s, 56.0 * s);
        fill_rounded(rt, glyph_rect, 8.0 * s, &accent);
        draw_text(rt, "A", &state.glyph_format, glyph_rect, &white);
        draw_text(rt, "Aevora Native Tooltip", &state.title_format, rect(444.0 * s, 25.0 * s, 718.0 * s, 47.0 * s), &white);
        draw_text(rt, "Shared native host · no WebView2", &state.body_format, rect(444.0 * s, 45.0 * s, 718.0 * s, 66.0 * s), &muted2);

        // --- P2 minimal dock row (16,190)-(540,254) ---
        let dock_rect = rect(DOCK_LEFT * s, DOCK_TOP * s, DOCK_RIGHT * s, DOCK_BOTTOM * s);
        fill_rounded(rt, dock_rect, 22.0 * s, &card);
        stroke_rounded(rt, dock_rect, 22.0 * s, 1.0 * s, &border);
        let pad_x = 12.0 * s;
        let pad_y = 7.0 * s;
        let viewport_left = (DOCK_LEFT + pad_x / s) * s;
        let viewport_top = (DOCK_TOP + 7.0) * s;
        let viewport_bottom = (DOCK_BOTTOM - 7.0) * s;
        let slots = state.items.len().min(MAX_VISIBLE);
        let clip_rect = rect(viewport_left, viewport_top, viewport_left + slots as f32 * ITEM_SLOT * s, viewport_bottom);
        let _ = pad_y;
        rt.PushAxisAlignedClip(&clip_rect, D2D1_ANTIALIAS_MODE_PER_PRIMITIVE);
        let slot = ITEM_SLOT * s;
        for (i, item) in state.items.iter().take(MAX_VISIBLE).enumerate() {
            let item_left = viewport_left + i as f32 * slot;
            let cx = item_left + slot * 0.5;
            let cy = viewport_top + (viewport_bottom - viewport_top) * 0.45;
            let icon_size = ITEM_SIZE * s;
            let icon_rect = rect(cx - icon_size * 0.5, cy - icon_size * 0.5, cx + icon_size * 0.5, cy + icon_size * 0.5);
            if let Some(bmp) = &item.bitmap {
                rt.DrawBitmap(bmp, Some(&icon_rect), 1.0, D2D1_BITMAP_INTERPOLATION_MODE_LINEAR, None);
            } else {
                fill_rounded(rt, icon_rect, 9.0 * s, &fallback_bg);
                let letter = item.name.chars().next().unwrap_or('?').to_string();
                draw_text(rt, &letter, &state.dock_fallback_format, icon_rect, &white);
            }
            let dot = D2D1_ELLIPSE {
                point: Vector2 { X: cx, Y: viewport_bottom - 6.0 * s },
                radiusX: 2.2 * s,
                radiusY: 2.2 * s,
            };
            if item.active {
                rt.FillEllipse(&dot, &active_dot);
            } else if let Some(b) = &dim_dot {
                rt.FillEllipse(&dot, b);
            }
        }
        rt.PopAxisAlignedClip();
    }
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
        if state.target.is_none() {
            if let Ok(t) = create_hwnd_target(&state.factory, hwnd, w as u32, h as u32) {
                state.target = Some(t);
            }
        }
        let Some(target) = state.target.take() else { return; };
        unsafe {
            target.BeginDraw();
            draw_scene(&target, w, h, s, state);
            match target.EndDraw(None, None) {
                Ok(()) => state.target = Some(target),
                Err(e) => {
                    if e.code() == D2DERR_RECREATE_TARGET {
                        let _ = InvalidateRect(Some(hwnd), None, false);
                    } else {
                        state.target = Some(target);
                    }
                }
            }
        }
    });
}

unsafe extern "system" fn wnd_proc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    match msg {
        WM_NCHITTEST => LRESULT(HTTRANSPARENT as isize),
        WM_ERASEBKGND => LRESULT(1),
        WM_PAINT => { paint(hwnd); LRESULT(0) }
        WM_TIMER => {
            if wparam.0 == TIMER_EXIT_ID {
                unsafe { let _ = DestroyWindow(hwnd); }
                return LRESULT(0);
            }
            let _ = InvalidateRect(Some(hwnd), None, false);
            schedule_next_tick(hwnd);
            LRESULT(0)
        }
        WM_DPICHANGED => {
            STATE.with(|cell| {
                if let Some(state) = cell.borrow_mut().as_mut() { state.target = None; }
            });
            let _ = InvalidateRect(Some(hwnd), None, false);
            LRESULT(0)
        }
        WM_CLOSE => { unsafe { let _ = DestroyWindow(hwnd); } LRESULT(0) }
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
    alpha: u8,
    exit_after: Option<u64>,
    snapshot: Option<String>,
}

fn parse_args() -> Args {
    let s = system_scale();
    let mut a = Args {
        x: (200.0 * s).round() as i32,
        y: (500.0 * s).round() as i32,
        alpha: 238,
        exit_after: None,
        snapshot: arg_value("--snapshot"),
    };
    let raw: Vec<String> = std::env::args().skip(1).collect();
    let mut i = 0;
    while i < raw.len() {
        match raw[i].as_str() {
            "--x" => { if let Some(v) = raw.get(i + 1).and_then(|v| v.parse().ok()) { a.x = v; i += 1; } }
            "--y" => { if let Some(v) = raw.get(i + 1).and_then(|v| v.parse().ok()) { a.y = v; i += 1; } }
            "--alpha" => { if let Some(v) = raw.get(i + 1).and_then(|v| v.parse::<u8>().ok()) { a.alpha = v.clamp(64, 255); i += 1; } }
            "--exit-after" => { if let Some(v) = raw.get(i + 1).and_then(|v| v.parse().ok()) { a.exit_after = Some(v); i += 1; } }
            "--snapshot" => { i += 1; }
            _ => {}
        }
        i += 1;
    }
    a
}

fn build_state() -> Result<SharedState> {
    let s = system_scale();
    let factory = create_d2d_factory()?;
    let dwrite = create_dwrite_factory()?;
    let time_format = create_text_format(&dwrite, "Segoe UI", 68.0 * s, DWRITE_FONT_WEIGHT_LIGHT, DWRITE_TEXT_ALIGNMENT_LEADING)?;
    let date_format = create_text_format(&dwrite, "Segoe UI", 15.5 * s, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_LEADING)?;
    let title_format = create_text_format(&dwrite, "Segoe UI", 14.0 * s, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_LEADING)?;
    let body_format = create_text_format(&dwrite, "Segoe UI", 11.5 * s, DWRITE_FONT_WEIGHT_REGULAR, DWRITE_TEXT_ALIGNMENT_LEADING)?;
    let glyph_format = create_text_format(&dwrite, "Segoe UI", 13.0 * s, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_CENTER)?;
    let dock_fallback_format = create_text_format(&dwrite, "Segoe UI", 17.0 * s, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_CENTER)?;

    let procs = running_processes();
    let icon_px = (ITEM_SIZE * s * 1.35).round() as u32;
    let mut items = Vec::new();
    for (name, path, hint) in dock_specs() {
        let raw = load_icon_bgra(&path, icon_px).map(|v| (icon_px, icon_px, v));
        let active = procs.iter().any(|p| p == &hint.to_lowercase());
        items.push(SharedItem { name, raw, bitmap: None, active });
    }

    Ok(SharedState {
        factory,
        target: None,
        time_format,
        date_format,
        title_format,
        body_format,
        glyph_format,
        dock_fallback_format,
        items,
    })
}

fn run() -> Result<()> {
    enable_dpi_awareness();
    let args = parse_args();
    let s = system_scale();
    let width = (LOGICAL_W * s).round() as i32;
    let height = (LOGICAL_H * s).round() as i32;

    let mut state = build_state()?;
    if let Some(path) = &args.snapshot {
        let factory = state.factory.clone();
        snapshot_bmp(&factory, path, width as u32, height as u32, |rt| {
            draw_scene(rt, width as f32, height as f32, s, &mut state);
        })?;
        return Ok(());
    }

    STATE.with(|cell| *cell.borrow_mut() = Some(state));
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
        let title = wide("Aevora Native Shared Host (Lab)");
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
        schedule_next_tick(hwnd);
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
                &HSTRING::from(format!("native-shared-host failed: {e:?}")),
                w!("Aevora Native Lab"),
                MB_OK | MB_ICONERROR,
            );
        }
    }
}
