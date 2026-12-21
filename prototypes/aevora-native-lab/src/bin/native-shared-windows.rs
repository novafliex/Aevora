//! Phase 5 feasibility probe — multiple layered windows sharing one native host.
//!
//! One process, one D2D factory, one DirectWrite factory, shared text formats and
//! shared icon source pixels, but **three separate layered top-level windows**
//! (clock / tooltip / minimal dock) each with its own HwndRenderTarget, as a
//! production native UI host would use. Measures the fixed-cost amortization and
//! per-window marginal cost (extends the single-window `native-shared-host` probe).
//! Not deployed; no Aevora settings or user configuration are read/written.

#![windows_subsystem = "windows"]

use std::rc::Rc;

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

const CLASS_NAME: &str = "AevoraNativeSharedWindowsLab";
const TIMER_CLOCK: usize = 1;
const TIMER_EXIT: usize = 2;
const ITEM_SIZE: f32 = 38.0;
const ITEM_SLOT: f32 = 50.0;
const MAX_VISIBLE: usize = 10;

#[derive(Clone, Copy, PartialEq, Eq)]
enum Kind {
    Clock,
    Tooltip,
    Dock,
}

struct IconItem {
    name: String,
    raw: Option<(u32, u32, Vec<u8>)>,
    active: bool,
}

struct SharedData {
    factory: ID2D1Factory,
    time_format: IDWriteTextFormat,
    date_format: IDWriteTextFormat,
    title_format: IDWriteTextFormat,
    body_format: IDWriteTextFormat,
    glyph_format: IDWriteTextFormat,
    fallback_format: IDWriteTextFormat,
    items: Vec<IconItem>,
}

struct WindowState {
    kind: Kind,
    shared: Rc<SharedData>,
    target: Option<ID2D1HwndRenderTarget>,
    bitmaps: Vec<Option<ID2D1Bitmap>>,
    visible: bool,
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

fn build_shared() -> Result<Rc<SharedData>> {
    let s = system_scale();
    let factory = create_d2d_factory()?;
    let dwrite = create_dwrite_factory()?;
    let time_format = create_text_format(&dwrite, "Segoe UI", 68.0 * s, DWRITE_FONT_WEIGHT_LIGHT, DWRITE_TEXT_ALIGNMENT_LEADING)?;
    let date_format = create_text_format(&dwrite, "Segoe UI", 15.5 * s, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_LEADING)?;
    let title_format = create_text_format(&dwrite, "Segoe UI", 14.0 * s, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_LEADING)?;
    let body_format = create_text_format(&dwrite, "Segoe UI", 11.5 * s, DWRITE_FONT_WEIGHT_REGULAR, DWRITE_TEXT_ALIGNMENT_LEADING)?;
    let glyph_format = create_text_format(&dwrite, "Segoe UI", 13.0 * s, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_CENTER)?;
    let fallback_format = create_text_format(&dwrite, "Segoe UI", 17.0 * s, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_CENTER)?;

    let procs = running_processes();
    let icon_px = (ITEM_SIZE * s * 1.35).round() as u32;
    let mut items = Vec::new();
    for (name, path, hint) in dock_specs() {
        let raw = load_icon_bgra(&path, icon_px).map(|v| (icon_px, icon_px, v));
        let active = procs.iter().any(|p| p == &hint.to_lowercase());
        items.push(IconItem { name, raw, active });
    }

    Ok(Rc::new(SharedData {
        factory,
        time_format,
        date_format,
        title_format,
        body_format,
        glyph_format,
        fallback_format,
        items,
    }))
}

fn draw_clock(rt: &ID2D1RenderTarget, w: f32, h: f32, s: f32, shared: &SharedData) {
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
        rt.Clear(Some(&color(0.0, 0.0, 0.0, 1.0)));
        let inset = 0.75 * s;
        let card_rect = rect(inset, inset, w - inset, h - inset);
        fill_rounded(rt, card_rect, 24.0 * s, &card);
        stroke_rounded(rt, card_rect, 24.0 * s, 1.0 * s, &border);
        let parts = local_parts();
        draw_text(rt, &parts.time_text(false), &shared.time_format, rect(28.0 * s, 16.0 * s, w - 20.0 * s, 106.0 * s), &white);
        fill_rect(rt, rect(28.0 * s, 116.0 * s, 31.0 * s, 136.0 * s), &accent);
        draw_text(rt, &parts.date_text(), &shared.date_format, rect(42.0 * s, 112.0 * s, w - 20.0 * s, 140.0 * s), &muted);
    }
}

fn draw_tooltip(rt: &ID2D1RenderTarget, w: f32, h: f32, s: f32, shared: &SharedData) {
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
        draw_text(rt, "A", &shared.glyph_format, glyph_rect, &white);
        draw_text(rt, "Aevora Native Tooltip", &shared.title_format, rect(52.0 * s, 9.0 * s, w - 14.0 * s, 31.0 * s), &white);
        draw_text(rt, "Shared host · separate layered window", &shared.body_format, rect(52.0 * s, 29.0 * s, w - 14.0 * s, 50.0 * s), &muted);
    }
}

fn draw_dock(rt: &ID2D1RenderTarget, _w: f32, h: f32, s: f32, state: &mut WindowState) {
    let shared = state.shared.clone();
    if state.bitmaps.len() != shared.items.len() {
        state.bitmaps = vec![None; shared.items.len()];
    }
    for (i, item) in shared.items.iter().enumerate() {
        if state.bitmaps[i].is_none() {
            if let Some((iw, ih, raw)) = &item.raw {
                state.bitmaps[i] = create_bitmap_from_bgra(rt, *iw, *ih, raw).ok();
            }
        }
    }
    let (Ok(card), Ok(border), Ok(white), Ok(accent), Ok(fallback_bg)) = (unsafe {
        (
            rt.CreateSolidColorBrush(&color(0.075, 0.085, 0.105, 1.0), None),
            rt.CreateSolidColorBrush(&color(1.0, 1.0, 1.0, 0.16), None),
            rt.CreateSolidColorBrush(&color(0.84, 0.88, 0.94, 1.0), None),
            rt.CreateSolidColorBrush(&color(0.35, 0.66, 1.0, 1.0), None),
            rt.CreateSolidColorBrush(&color(0.20, 0.23, 0.29, 1.0), None),
        )
    }) else {
        return;
    };
    let dim_dot = unsafe { rt.CreateSolidColorBrush(&color(1.0, 1.0, 1.0, 0.26), None).ok() };
    unsafe {
        rt.Clear(Some(&color(0.0, 0.0, 0.0, 1.0)));
        let inset = 0.75;
        let card_rect = rect(inset, inset, (_w).min(524.0 * s) - inset, h - inset);
        fill_rounded(rt, card_rect, 22.0 * s, &card);
        stroke_rounded(rt, card_rect, 22.0 * s, 1.0 * s, &border);
        let pad_x = 12.0 * s;
        let pad_y = 7.0 * s;
        let viewport_top = pad_y;
        let viewport_bottom = h - pad_y;
        let slots = shared.items.len().min(MAX_VISIBLE);
        let clip_rect = rect(pad_x, viewport_top, pad_x + slots as f32 * ITEM_SLOT * s, viewport_bottom);
        rt.PushAxisAlignedClip(&clip_rect, D2D1_ANTIALIAS_MODE_PER_PRIMITIVE);
        let slot = ITEM_SLOT * s;
        for (i, item) in shared.items.iter().take(MAX_VISIBLE).enumerate() {
            let cx = pad_x + i as f32 * slot + slot * 0.5;
            let cy = viewport_top + (viewport_bottom - viewport_top) * 0.45;
            let icon_size = ITEM_SIZE * s;
            let icon_rect = rect(cx - icon_size * 0.5, cy - icon_size * 0.5, cx + icon_size * 0.5, cy + icon_size * 0.5);
            if let Some(bmp) = &state.bitmaps[i] {
                rt.DrawBitmap(bmp, Some(&icon_rect), 1.0, D2D1_BITMAP_INTERPOLATION_MODE_LINEAR, None);
            } else {
                fill_rounded(rt, icon_rect, 9.0 * s, &fallback_bg);
                let letter = item.name.chars().next().unwrap_or('?').to_string();
                draw_text(rt, &letter, &shared.fallback_format, icon_rect, &white);
            }
            let dot = D2D1_ELLIPSE {
                point: Vector2 { X: cx, Y: viewport_bottom - 6.0 * s },
                radiusX: 2.2 * s,
                radiusY: 2.2 * s,
            };
            if item.active {
                rt.FillEllipse(&dot, &accent);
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

    let ptr = unsafe { GetWindowLongPtrW(hwnd, GWLP_USERDATA) } as *mut WindowState;
    if ptr.is_null() {
        return;
    }
    let state = unsafe { &mut *ptr };
    if !state.visible {
        return;
    }
    if state.target.is_none() {
        let factory = state.shared.factory.clone();
        if let Ok(t) = create_hwnd_target(&factory, hwnd, w as u32, h as u32) {
            state.target = Some(t);
        }
    }
    let Some(target) = state.target.take() else { return; };
    unsafe {
        target.BeginDraw();
        match state.kind {
            Kind::Clock => draw_clock(&target, w, h, s, &state.shared),
            Kind::Tooltip => draw_tooltip(&target, w, h, s, &state.shared),
            Kind::Dock => draw_dock(&target, w, h, s, state),
        }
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
}

fn schedule_clock_tick(hwnd: HWND) {
    let ms = local_parts().ms_to_next_tick(false);
    unsafe { let _ = SetTimer(Some(hwnd), TIMER_CLOCK, ms, None); }
}

unsafe extern "system" fn wnd_proc(hwnd: HWND, msg: u32, wparam: WPARAM, lparam: LPARAM) -> LRESULT {
    match msg {
        WM_NCHITTEST => LRESULT(HTTRANSPARENT as isize),
        WM_ERASEBKGND => LRESULT(1),
        WM_PAINT => { paint(hwnd); LRESULT(0) }
        WM_TIMER => {
            if wparam.0 == TIMER_EXIT {
                let _ = DestroyWindow(hwnd);
                return LRESULT(0);
            }
            if wparam.0 == TIMER_CLOCK {
                let _ = InvalidateRect(Some(hwnd), None, false);
                schedule_clock_tick(hwnd);
            }
            LRESULT(0)
        }
        WM_DPICHANGED => {
            let ptr = GetWindowLongPtrW(hwnd, GWLP_USERDATA) as *mut WindowState;
            if !ptr.is_null() { (*ptr).target = None; }
            let _ = InvalidateRect(Some(hwnd), None, false);
            LRESULT(0)
        }
        WM_CLOSE => { let _ = DestroyWindow(hwnd); LRESULT(0) }
        WM_DESTROY => {
            let _ = KillTimer(Some(hwnd), TIMER_CLOCK);
            let _ = KillTimer(Some(hwnd), TIMER_EXIT);
            PostQuitMessage(0);
            LRESULT(0)
        }
        WM_NCDESTROY => {
            let ptr = GetWindowLongPtrW(hwnd, GWLP_USERDATA) as *mut WindowState;
            if !ptr.is_null() {
                SetWindowLongPtrW(hwnd, GWLP_USERDATA, 0);
                drop(Box::from_raw(ptr));
            }
            DefWindowProcW(hwnd, msg, wparam, lparam)
        }
        _ => DefWindowProcW(hwnd, msg, wparam, lparam),
    }
}

fn create_layered(
    hinstance: HINSTANCE,
    class_name: &[u16],
    title: &str,
    x: i32,
    y: i32,
    width: i32,
    height: i32,
    state: Box<WindowState>,
) -> Result<HWND> {
    let title_w = wide(title);
    let hwnd = unsafe {
        CreateWindowExW(
            WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TOPMOST | WS_EX_TRANSPARENT,
            PCWSTR(class_name.as_ptr()),
            PCWSTR(title_w.as_ptr()),
            WS_POPUP,
            x,
            y,
            width,
            height,
            None,
            None,
            Some(hinstance),
            None,
        )?
    };
    let raw = Box::into_raw(state);
    unsafe {
        SetWindowLongPtrW(hwnd, GWLP_USERDATA, raw as isize);
        setup_layered(hwnd, 238);
    }
    Ok(hwnd)
}

fn run() -> Result<()> {
    enable_dpi_awareness();
    let s = system_scale();
    let exit_after: Option<u64> = arg_value("--exit-after").and_then(|v| v.parse().ok());
    let hide_tooltip = std::env::args().any(|a| a == "--hide-tooltip");
    let shared = build_shared()?;

    let (clock_w, clock_h) = ((360.0 * s).round() as i32, (150.0 * s).round() as i32);
    let (tip_w, tip_h) = ((340.0 * s).round() as i32, (60.0 * s).round() as i32);
    let (dock_w, dock_h) = ((12.0 * 2.0 * s + 10.0 * ITEM_SLOT * s).round() as i32, ((7.0 * 2.0 + 50.0) * s).round() as i32);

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

        let make_state = |kind: Kind, visible: bool| -> Box<WindowState> {
            let len = if kind == Kind::Dock { shared.items.len() } else { 0 };
            Box::new(WindowState { kind, shared: shared.clone(), target: None, bitmaps: vec![None; len], visible })
        };

        // Position the three windows away from each other for independent rendering.
        let clock = create_layered(hinstance, &class_name, "Aevora Shared Windows Clock (Lab)", (120.0 * s) as i32, (520.0 * s) as i32, clock_w, clock_h, make_state(Kind::Clock, true))?;
        let tooltip = create_layered(hinstance, &class_name, "Aevora Shared Windows Tooltip (Lab)", (700.0 * s) as i32, (520.0 * s) as i32, tip_w, tip_h, make_state(Kind::Tooltip, !hide_tooltip))?;
        let dock = create_layered(hinstance, &class_name, "Aevora Shared Windows Dock (Lab)", (240.0 * s) as i32, (760.0 * s) as i32, dock_w, dock_h, make_state(Kind::Dock, true))?;

        let _ = ShowWindow(clock, SW_SHOWNOACTIVATE);
        if !hide_tooltip {
            let _ = ShowWindow(tooltip, SW_SHOWNOACTIVATE);
        }
        let _ = ShowWindow(dock, SW_SHOWNOACTIVATE);
        let _ = InvalidateRect(Some(clock), None, false);
        let _ = InvalidateRect(Some(tooltip), None, false);
        let _ = InvalidateRect(Some(dock), None, false);
        schedule_clock_tick(clock);
        if let Some(secs) = exit_after {
            let _ = SetTimer(Some(clock), TIMER_EXIT, (secs.saturating_mul(1000)).max(50) as u32, None);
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
                &HSTRING::from(format!("native-shared-windows failed: {e:?}")),
                w!("Aevora Native Lab"),
                MB_OK | MB_ICONERROR,
            );
        }
    }
}
