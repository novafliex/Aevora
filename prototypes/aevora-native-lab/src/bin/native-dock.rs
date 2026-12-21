//! P2 — Minimal native Dock prototype (performance / visual comparison only).
//!
//! Horizontal dock pill with real shell icons, running indicators, hover scale,
//! wheel scrolling with whole-icon snap, and copy-safe app activation on click.
//! It is standalone, does not read Aevora state/settings, and is never installed.
//! `--snapshot <file.bmp>` renders the dock off-screen and exits.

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
use windows::Win32::UI::Controls::WM_MOUSELEAVE;
use windows::Win32::UI::Input::KeyboardAndMouse::{TrackMouseEvent, TME_LEAVE, TRACKMOUSEEVENT};
use windows::Win32::UI::Shell::ShellExecuteW;
use windows::Win32::UI::WindowsAndMessaging::*;

const CLASS_NAME: &str = "AevoraNativeDockLab";
const TIMER_EXIT_ID: usize = 9;
const MAX_VISIBLE: usize = 10;

const ITEM_SIZE: f32 = 38.0;
const ITEM_SLOT: f32 = 50.0;
const PAD_X: f32 = 12.0;
const PAD_Y: f32 = 7.0;
const HOVER_SCALE: f32 = 1.2;

struct DockItem {
    name: String,
    path: String,
    exe_hint: String,
    raw: Option<(u32, u32, Vec<u8>)>,
    bitmap: Option<ID2D1Bitmap>,
    active: bool,
}

struct DockState {
    factory: ID2D1Factory,
    target: Option<ID2D1HwndRenderTarget>,
    fallback_format: IDWriteTextFormat,
    items: Vec<DockItem>,
    hover: Option<usize>,
    scroll_px: f32,
    hover_tracked: bool,
    launch: bool,
}

thread_local! {
    static STATE: RefCell<Option<DockState>> = const { RefCell::new(None) };
}

fn item_specs() -> Vec<(String, String, String)> {
    // Illustrative sample paths for standalone visual/resource measurement only.
    // They are not a real activation/launch acceptance dataset (applications may live on
    // other drives or be installed elsewhere). Launching is disabled by default; a real
    // activation trial must read real paths from the stable Dock state.yml or use an
    // explicit test probe without modifying user configuration.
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
                    if Process32NextW(snap, &mut entry).is_err() {
                        break;
                    }
                }
            }
            let _ = CloseHandle(snap);
        }
    }
    names
}

fn refresh_active(state: &mut DockState) {
    let procs = running_processes();
    for item in state.items.iter_mut() {
        item.active = procs.iter().any(|p| p == &item.exe_hint.to_lowercase());
    }
}

fn window_size(s: f32) -> (i32, i32) {
    (
        ((PAD_X * 2.0 + MAX_VISIBLE as f32 * ITEM_SLOT) * s).round() as i32,
        ((PAD_Y * 2.0 + 50.0) * s).round() as i32,
    )
}

fn draw_scene(rt: &ID2D1RenderTarget, w: f32, h: f32, s: f32, state: &mut DockState) {
    // Lazily upload icon bitmaps on first draw.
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
            rt.CreateSolidColorBrush(&color(1.0, 1.0, 1.0, 0.16), None),
            rt.CreateSolidColorBrush(&color(1.0, 1.0, 1.0, 0.12), None),
            rt.CreateSolidColorBrush(&color(0.35, 0.66, 1.0, 1.0), None),
            rt.CreateSolidColorBrush(&color(0.84, 0.88, 0.94, 1.0), None),
            rt.CreateSolidColorBrush(&color(0.20, 0.23, 0.29, 1.0), None),
        )
    };
    let (Ok(card), Ok(border), Ok(hover_bg), Ok(accent), Ok(white), Ok(fallback_bg)) = brushes else {
        return;
    };

    unsafe {
        rt.Clear(Some(&color(0.0, 0.0, 0.0, 1.0)));
        let inset = 0.75;
        let card_rect = rect(inset, inset, w - inset, h - inset);
        fill_rounded(rt, card_rect, 22.0 * s, &card);
        stroke_rounded(rt, card_rect, 22.0 * s, 1.0 * s, &border);

        let pad_x = PAD_X * s;
        let pad_y = PAD_Y * s;
        let viewport_left = pad_x;
        let viewport_top = pad_y;
        let viewport_bottom = h - pad_y;
        let slots = state.items.len().min(MAX_VISIBLE);
        let viewport_w = slots as f32 * ITEM_SLOT * s;
        let clip_rect = rect(viewport_left, viewport_top, viewport_left + viewport_w, viewport_bottom);
        rt.PushAxisAlignedClip(&clip_rect, D2D1_ANTIALIAS_MODE_PER_PRIMITIVE);

        let slot = ITEM_SLOT * s;
        let dim_brush = rt.CreateSolidColorBrush(&color(1.0, 1.0, 1.0, 0.26), None).ok();
        for (i, item) in state.items.iter().enumerate() {
            let item_left = viewport_left + i as f32 * slot - state.scroll_px;
            let item_right = item_left + slot;
            if item_right < viewport_left - slot || item_left > viewport_left + viewport_w + slot {
                continue;
            }
            let cx = item_left + slot * 0.5;
            let cy = viewport_top + (viewport_bottom - viewport_top) * 0.45;
            let is_hover = state.hover == Some(i);
            let highlight = rect(item_left + 2.0 * s, viewport_top + 2.0 * s, item_right - 2.0 * s, viewport_bottom - 2.0 * s);
            if is_hover {
                fill_rounded(rt, highlight, 12.0 * s, &hover_bg);
            }
            let base_size = ITEM_SIZE * s;
            let icon_size = if is_hover { base_size * HOVER_SCALE } else { base_size };
            let icon_rect = rect(cx - icon_size * 0.5, cy - icon_size * 0.5, cx + icon_size * 0.5, cy + icon_size * 0.5);
            if let Some(bmp) = &item.bitmap {
                rt.DrawBitmap(bmp, Some(&icon_rect), 1.0, D2D1_BITMAP_INTERPOLATION_MODE_LINEAR, None);
            } else {
                fill_rounded(rt, icon_rect, 9.0 * s, &fallback_bg);
                let letter = item.name.chars().next().unwrap_or('?').to_string();
                draw_text(rt, &letter, &state.fallback_format, icon_rect, &white);
            }

            // Running indicator dot.
            let dot_center = Vector2 { X: cx, Y: viewport_bottom - 6.0 * s };
            let dot = D2D1_ELLIPSE { point: dot_center, radiusX: 2.2 * s, radiusY: 2.2 * s };
            if item.active {
                rt.FillEllipse(&dot, &accent);
            } else if let Some(b) = &dim_brush {
                rt.FillEllipse(&dot, b);
            }
        }
        rt.PopAxisAlignedClip();
    }
}

fn paint(hwnd: HWND) {
    unsafe {
        let mut ps = PAINTSTRUCT::default();
        let _ = BeginPaint(hwnd, &mut ps);
        let _ = EndPaint(hwnd, &ps);
    }
    let mut rc = RECT::default();
    unsafe { let _ = GetClientRect(hwnd, &mut rc); }
    let w = (rc.right - rc.left).max(1) as f32;
    let h = (rc.bottom - rc.top).max(1) as f32;
    let s = dpi_scale(hwnd);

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

fn wheel_scroll(current: f32, steps: f32, slot: f32, max_scroll: f32) -> f32 {
    // Wheel down (negative steps) moves right; snap to whole icon slots.
    let target = current - steps * slot;
    if target >= max_scroll - slot * 0.5 {
        max_scroll
    } else if slot <= 0.0 {
        0.0
    } else {
        (target / slot).round().clamp(0.0, max_scroll / slot) * slot
    }
}

fn hit_test(hwnd: HWND, state: &DockState, x: f32, y: f32) -> Option<usize> {
    let s = dpi_scale(hwnd);
    let mut rc = RECT::default();
    unsafe { let _ = GetClientRect(hwnd, &mut rc); }
    let h = (rc.bottom - rc.top) as f32;
    let pad_x = PAD_X * s;
    let pad_y = PAD_Y * s;
    if x < pad_x || y < pad_y || y > h - pad_y {
        return None;
    }
    let slots = state.items.len().min(MAX_VISIBLE);
    let viewport_w = slots as f32 * ITEM_SLOT * s;
    if x > pad_x + viewport_w {
        return None;
    }
    let slot = ITEM_SLOT * s;
    let index = ((x - pad_x + state.scroll_px) / slot).floor() as isize;
    if index < 0 || index as usize >= state.items.len() {
        return None;
    }
    Some(index as usize)
}

unsafe extern "system" fn wnd_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    match msg {
        WM_ERASEBKGND => LRESULT(1),
        WM_PAINT => {
            paint(hwnd);
            LRESULT(0)
        }
        WM_MOUSEMOVE => {
            let x = (lparam.0 & 0xFFFF) as i16 as f32;
            let y = ((lparam.0 >> 16) & 0xFFFF) as i16 as f32;
            STATE.with(|cell| {
                if let Some(state) = cell.borrow_mut().as_mut() {
                    let next = hit_test(hwnd, state, x, y);
                    if !state.hover_tracked {
                        let mut tme = TRACKMOUSEEVENT {
                            cbSize: std::mem::size_of::<TRACKMOUSEEVENT>() as u32,
                            dwFlags: TME_LEAVE,
                            hwndTrack: hwnd,
                            dwHoverTime: 0,
                        };
                        let _ = TrackMouseEvent(&mut tme);
                        state.hover_tracked = true;
                    }
                    if next != state.hover {
                        state.hover = next;
                        let _ = InvalidateRect(Some(hwnd), None, false);
                    }
                }
            });
            LRESULT(0)
        }
        WM_MOUSELEAVE => {
            STATE.with(|cell| {
                if let Some(state) = cell.borrow_mut().as_mut() {
                    state.hover = None;
                    state.hover_tracked = false;
                }
            });
            let _ = InvalidateRect(Some(hwnd), None, false);
            LRESULT(0)
        }
        WM_MOUSEWHEEL => {
            let delta = ((wparam.0 >> 16) & 0xFFFF) as i16 as i32;
            let steps = delta as f32 / 120.0;
            STATE.with(|cell| {
                if let Some(state) = cell.borrow_mut().as_mut() {
                    let s = dpi_scale(hwnd);
                    let slots = state.items.len().min(MAX_VISIBLE);
                    let max_scroll = state.items.len().saturating_sub(slots) as f32 * ITEM_SLOT * s;
                    let slot = ITEM_SLOT * s;
                    state.scroll_px = wheel_scroll(state.scroll_px, steps, slot, max_scroll);
                    let _ = InvalidateRect(Some(hwnd), None, false);
                }
            });
            LRESULT(0)
        }
        WM_LBUTTONUP => {
            let mut launch_path: Option<String> = None;
            STATE.with(|cell| {
                let mut borrowed = cell.borrow_mut();
                if let Some(state) = borrowed.as_mut() {
                    if let Some(i) = state.hover {
                        if state.launch {
                            if let Some(item) = state.items.get(i) {
                                launch_path = Some(item.path.clone());
                            }
                        }
                    }
                }
            });
            if let Some(path) = launch_path {
                let op = wide("open");
                let file = wide(&path);
                let _ = ShellExecuteW(None, PCWSTR(op.as_ptr()), PCWSTR(file.as_ptr()), PCWSTR::null(), PCWSTR::null(), SW_SHOWNORMAL);
                STATE.with(|cell| {
                    if let Some(state) = cell.borrow_mut().as_mut() {
                        refresh_active(state);
                    }
                });
                let _ = InvalidateRect(Some(hwnd), None, false);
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
                let _ = KillTimer(Some(hwnd), TIMER_EXIT_ID);
                PostQuitMessage(0);
            }
            LRESULT(0)
        }
        _ => unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) },
    }
}

struct Args {
    x: Option<i32>,
    y: Option<i32>,
    alpha: u8,
    exit_after: Option<u64>,
    launch: bool,
    snapshot: Option<String>,
}

fn parse_args() -> Args {
    // Launching external apps is disabled by default: item_specs() contains illustrative
    // sample paths for visual/resource measurements, not real activation acceptance.
    // Pass --allow-launch only for an explicit test with verified paths or test probes.
    let mut a = Args { x: None, y: None, alpha: 238, exit_after: None, launch: false, snapshot: arg_value("--snapshot") };
    let raw: Vec<String> = std::env::args().skip(1).collect();
    let mut i = 0;
    while i < raw.len() {
        match raw[i].as_str() {
            "--x" => { if let Some(v) = raw.get(i + 1).and_then(|v| v.parse().ok()) { a.x = Some(v); i += 1; } }
            "--y" => { if let Some(v) = raw.get(i + 1).and_then(|v| v.parse().ok()) { a.y = Some(v); i += 1; } }
            "--alpha" => { if let Some(v) = raw.get(i + 1).and_then(|v| v.parse::<u8>().ok()) { a.alpha = v.clamp(64, 255); i += 1; } }
            "--allow-launch" => a.launch = true,
            "--no-launch" => a.launch = false,
            "--exit-after" => { if let Some(v) = raw.get(i + 1).and_then(|v| v.parse().ok()) { a.exit_after = Some(v); i += 1; } }
            "--snapshot" => { i += 1; }
            _ => {}
        }
        i += 1;
    }
    a
}

fn build_state(args: &Args) -> Result<DockState> {
    let s = system_scale();
    let factory = create_d2d_factory()?;
    let dwrite = create_dwrite_factory()?;
    let fallback_format = create_text_format(&dwrite, "Segoe UI", 17.0 * s, DWRITE_FONT_WEIGHT_SEMI_BOLD, DWRITE_TEXT_ALIGNMENT_CENTER)?;

    let specs = item_specs();
    let mut items = Vec::with_capacity(specs.len());
    let icon_px = (ITEM_SIZE * s * 1.35).round() as u32;
    for (name, path, exe_hint) in specs {
        let raw = load_icon_bgra(&path, icon_px).map(|v| (icon_px, icon_px, v));
        items.push(DockItem { name, path, exe_hint, raw, bitmap: None, active: false });
    }

    let mut state = DockState {
        factory,
        target: None,
        fallback_format,
        items,
        hover: None,
        scroll_px: 0.0,
        hover_tracked: false,
        launch: args.launch,
    };
    refresh_active(&mut state);
    Ok(state)
}

fn run() -> Result<()> {
    enable_dpi_awareness();
    let args = parse_args();
    let s = system_scale();
    let (width, height) = window_size(s);

    if let Some(path) = &args.snapshot {
        let mut state = build_state(&args)?;
        let factory = state.factory.clone();
        snapshot_bmp(&factory, path, width as u32, height as u32, |rt| {
            draw_scene(rt, width as f32, height as f32, s, &mut state);
        })?;
        return Ok(());
    }

    let screen_w = unsafe { GetSystemMetrics(SM_CXSCREEN) };
    let screen_h = unsafe { GetSystemMetrics(SM_CYSCREEN) };
    let x = args.x.unwrap_or_else(|| (screen_w - width) / 2);
    let y = args.y.unwrap_or_else(|| screen_h - height - (16.0 * s).round() as i32);

    let state = build_state(&args)?;
    STATE.with(|cell| *cell.borrow_mut() = Some(state));

    unsafe {
        let hinstance = HINSTANCE(GetModuleHandleW(None)?.0);
        let class_name = wide(CLASS_NAME);
        let cursor = LoadCursorW(None, IDC_ARROW).unwrap_or_default();
        let wc = WNDCLASSW {
            style: CS_HREDRAW | CS_VREDRAW,
            lpfnWndProc: Some(wnd_proc),
            hInstance: hinstance,
            hCursor: cursor,
            lpszClassName: PCWSTR(class_name.as_ptr()),
            ..Default::default()
        };
        RegisterClassW(&wc);
        let title = wide("Aevora Native Dock (Lab)");
        let hwnd = CreateWindowExW(
            WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TOPMOST,
            PCWSTR(class_name.as_ptr()),
            PCWSTR(title.as_ptr()),
            WS_POPUP,
            x,
            y,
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

#[cfg(test)]
mod tests {
    use super::wheel_scroll;

    #[test]
    fn wheel_scroll_snaps_to_whole_slots_and_clamps() {
        // One notch down (steps = -1) moves exactly one icon slot.
        assert_eq!(wheel_scroll(0.0, -1.0, 50.0, 100.0), 50.0);
        // At the end it clamps to max_scroll.
        assert_eq!(wheel_scroll(50.0, -1.0, 50.0, 100.0), 100.0);
        assert_eq!(wheel_scroll(100.0, -1.0, 50.0, 100.0), 100.0);
        // Scrolling back to the start clamps to 0.
        assert_eq!(wheel_scroll(50.0, 1.0, 50.0, 100.0), 0.0);
        assert_eq!(wheel_scroll(0.0, 1.0, 50.0, 100.0), 0.0);
        // Partial offsets snap to the nearest slot, never leaving half icons.
        assert!(wheel_scroll(20.0, 0.0, 50.0, 200.0) % 50.0 == 0.0);
        assert!(wheel_scroll(70.0, -0.6, 50.0, 200.0) % 50.0 == 0.0);
        // Without overflow, wheel input cannot scroll.
        assert_eq!(wheel_scroll(0.0, -1.0, 50.0, 0.0), 0.0);
    }
}

fn main() {
    if let Err(e) = run() {
        unsafe {
            let _ = MessageBoxW(
                None,
                &HSTRING::from(format!("native-dock failed: {e:?}")),
                w!("Aevora Native Lab"),
                MB_OK | MB_ICONERROR,
            );
        }
    }
}
