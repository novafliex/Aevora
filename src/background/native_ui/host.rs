//! Windows message-loop host for the Aevora native shared UI layer (Phase 5).
//!
//! One background GUI thread owns all native component windows and the shared
//! Direct2D / DirectWrite factories. Commands are delivered with `PostMessageW`
//! (no polling). The host reuses the existing session interactive/lock state and
//! registers WTS session notifications for lock/unlock pausing; no WinEventHook is
//! added here and no user settings/state files are written.

use std::{
    cell::RefCell,
    collections::{HashMap, VecDeque},
    sync::{
        LazyLock,
        atomic::{AtomicBool, AtomicIsize, Ordering},
        mpsc,
    },
};

use windows::Win32::Foundation::*;
use windows::Win32::Graphics::Direct2D::Common::D2D_RECT_F;
use windows::Win32::Graphics::Direct2D::*;
use windows::Win32::Graphics::DirectWrite::*;
use windows::Win32::Graphics::Gdi::{BeginPaint, EndPaint, InvalidateRect, PAINTSTRUCT};
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
use windows::Win32::System::RemoteDesktop::{
    NOTIFY_FOR_THIS_SESSION, WTSRegisterSessionNotification, WTSUnRegisterSessionNotification,
};
use windows::Win32::UI::HiDpi::{
    DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2, GetDpiForSystem, GetDpiForWindow,
    SetProcessDpiAwarenessContext,
};
use windows::Win32::UI::WindowsAndMessaging::*;
use windows::core::*;

use crate::{
    error::Result,
    native_ui::{
        clock::{self, ClockSettings, ClockSpec},
        graphics::{self, Graphics},
    },
    utils::lock_free::TracedMutex,
    widgets::aevora_engine::Visibility,
};

const WM_NATIVE_UI_WAKE: u32 = WM_APP + 0x41;
const CLOCK_TIMER_ID: usize = 0x51;
const CLOCK_WINDOW_CLASS: &str = "AevoraNativeClock";
const CONTROL_WINDOW_CLASS: &str = "AevoraNativeUiHost";

static COMMANDS: LazyLock<TracedMutex<VecDeque<HostCommand>>> =
    LazyLock::new(|| TracedMutex::new(VecDeque::new()));
static CONTROL_HWND: AtomicIsize = AtomicIsize::new(0);
static STARTED: AtomicBool = AtomicBool::new(false);

enum HostCommand {
    Reconcile {
        revision: Option<u64>,
        specs: Vec<ClockSpec>,
    },
    SetVisibility(Visibility),
    Shutdown,
}

struct HostRuntime {
    graphics: Option<Graphics>,
    clocks: HashMap<isize, ClockWindow>,
    requested_count: usize,
    applied_revision: Option<u64>,
    visibility: Visibility,
    session_locked: bool,
    control_hwnd: HWND,
}

struct ClockWindow {
    spec: ClockSpec,
    hwnd: HWND,
    target: Option<ID2D1HwndRenderTarget>,
    timer_active: bool,
    shown: bool,
    rendered: bool,
}

thread_local! {
    static HOST: RefCell<Option<HostRuntime>> = const { RefCell::new(None) };
}

fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn enable_dpi_awareness() {
    unsafe {
        let _ = SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
    }
}

fn dpi_scale(hwnd: Option<HWND>) -> f32 {
    unsafe {
        let dpi = match hwnd {
            Some(hwnd) => GetDpiForWindow(hwnd),
            None => GetDpiForSystem(),
        };
        if dpi == 0 { 1.0 } else { dpi as f32 / 96.0 }
    }
}

pub fn start() -> Result<()> {
    // Tests exercise the command protocol without starting a desktop thread.
    if cfg!(test) {
        STARTED.store(true, Ordering::Release);
        return Ok(());
    }
    if STARTED.swap(true, Ordering::AcqRel) {
        return Ok(());
    }
    let (tx, rx) = mpsc::channel::<std::result::Result<(), String>>();
    crate::utils::spawn_named_thread("Aevora Native UI Host", move || {
        if let Err(err) = host_thread(tx) {
            log::error!("native_ui: host thread exited with error: {err}");
            crate::native_ui::publish_clock_ready(false);
        }
        CONTROL_HWND.store(0, Ordering::Release);
        STARTED.store(false, Ordering::Release);
    });
    match rx.recv_timeout(std::time::Duration::from_secs(5)) {
        Ok(Ok(())) => {
            log::info!("native_ui: shared host thread started");
            Ok(())
        }
        Ok(Err(err)) => {
            STARTED.store(false, Ordering::Release);
            Err(crate::error::AppError::from(format!(
                "native_ui host failed to start: {err}"
            )))
        }
        Err(err) => {
            STARTED.store(false, Ordering::Release);
            Err(crate::error::AppError::from(format!(
                "native_ui host start timed out: {err}"
            )))
        }
    }
}

fn send_command(command: HostCommand) -> Result<()> {
    if !STARTED.load(Ordering::Acquire) {
        return Ok(());
    }
    COMMANDS.lock().push_back(command);
    // A command queued during the initial thread startup is drained once
    // the control window is created. Read the handle after enqueueing.
    let hwnd = CONTROL_HWND.load(Ordering::Acquire);
    if hwnd == 0 {
        return Ok(());
    }
    unsafe {
        PostMessageW(
            Some(HWND(hwnd as *mut core::ffi::c_void)),
            WM_NATIVE_UI_WAKE,
            WPARAM(0),
            LPARAM(0),
        )?;
    }
    Ok(())
}

pub fn send_reconcile(revision: Option<u64>, specs: Vec<ClockSpec>) -> Result<()> {
    send_command(HostCommand::Reconcile { revision, specs })
}

pub fn send_visibility(visibility: Visibility) -> Result<()> {
    send_command(HostCommand::SetVisibility(visibility))
}

pub fn shutdown() {
    let _ = send_command(HostCommand::Shutdown);
}

fn host_thread(tx: mpsc::Sender<std::result::Result<(), String>>) -> Result<()> {
    enable_dpi_awareness();

    let hinstance = unsafe { HINSTANCE(GetModuleHandleW(None)?.0) };
    if !crate::native_ui::host_enabled() {
        let _ = tx.send(Ok(()));
        return Ok(());
    }
    let clock_class = wide(CLOCK_WINDOW_CLASS);
    unsafe {
        let clock_wc = WNDCLASSW {
            style: CS_HREDRAW | CS_VREDRAW,
            lpfnWndProc: Some(clock_proc),
            hInstance: hinstance,
            lpszClassName: PCWSTR(clock_class.as_ptr()),
            ..Default::default()
        };
        RegisterClassW(&clock_wc);

        let control_class = wide(CONTROL_WINDOW_CLASS);
        let control_wc = WNDCLASSW {
            lpfnWndProc: Some(control_proc),
            hInstance: hinstance,
            lpszClassName: PCWSTR(control_class.as_ptr()),
            ..Default::default()
        };
        RegisterClassW(&control_wc);

        let control_title = wide("Aevora Native UI Host");
        let control = CreateWindowExW(
            WS_EX_TOOLWINDOW,
            PCWSTR(control_class.as_ptr()),
            PCWSTR(control_title.as_ptr()),
            WS_POPUP,
            0,
            0,
            0,
            0,
            None,
            None,
            Some(hinstance),
            None,
        )?;
        let _ = WTSRegisterSessionNotification(control, NOTIFY_FOR_THIS_SESSION);

        let locked =
            !crate::platform::session::is_interactive() || crate::platform::session::is_locked();
        HOST.with(|cell| {
            *cell.borrow_mut() = Some(HostRuntime {
                graphics: None,
                clocks: HashMap::new(),
                requested_count: 0,
                applied_revision: None,
                visibility: if crate::widgets::manager::GAME_MODE_ACTIVE.load(Ordering::Acquire) {
                    Visibility::Fullscreen
                } else {
                    Visibility::Visible
                },
                session_locked: locked,
                control_hwnd: control,
            });
        });
        CONTROL_HWND.store(control.0 as isize, Ordering::Release);
        let _ = tx.send(Ok(()));
        drain_commands();

        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
        CONTROL_HWND.store(0, Ordering::Release);
        let _ = WTSUnRegisterSessionNotification(control);
        HOST.with(|cell| *cell.borrow_mut() = None);
    }
    Ok(())
}

fn drain_commands() {
    loop {
        let command = COMMANDS.lock().pop_front();
        let Some(command) = command else {
            break;
        };
        HOST.with(|cell| {
            let mut borrowed = cell.borrow_mut();
            let Some(host) = borrowed.as_mut() else {
                return;
            };
            match command {
                HostCommand::Reconcile { revision, specs } => reconcile_host(host, revision, specs),
                HostCommand::SetVisibility(visibility) => {
                    host.visibility = visibility;
                    apply_visibility(host);
                }
                HostCommand::Shutdown => {
                    let keys: Vec<isize> = host.clocks.keys().copied().collect();
                    for key in keys {
                        if let Some(clock) = host.clocks.remove(&key) {
                            unsafe {
                                let _ = DestroyWindow(clock.hwnd);
                            }
                        }
                    }
                    unsafe {
                        let _ = DestroyWindow(host.control_hwnd);
                    }
                }
            }
        });
    }
}

fn should_render(visibility: Visibility, session_locked: bool) -> bool {
    matches!(
        visibility,
        Visibility::Visible | Visibility::PartiallyOccluded
    ) && !session_locked
        && crate::platform::session::is_interactive()
}

fn logical_rect_to_physical(
    rect: &crate::widgets::aevora_engine::LayoutRect,
    hwnd: Option<HWND>,
) -> (i32, i32, i32, i32) {
    let s = dpi_scale(hwnd);
    // Use full display bounds like Workspace. Taskbar visibility must not move one
    // half of the stack independently. Keep the old anchor for saved v1 layouts.
    if *rect == clock::SIGNATURE_RECT {
        // Reference geometry: 2560 x 1440 at 150% -> CSS 1706 x 960.
        // Time text starts at x=~100 CSS (6.0%), y=~137 CSS (14.3%); the date line
        // ends at x=~489 CSS and the clock block spans ~266 CSS in height.
        let width = unsafe { GetSystemMetrics(SM_CXSCREEN) } as f32;
        let height = unsafe { GetSystemMetrics(SM_CYSCREEN) } as f32;
        let unit = (width / 2560.0).min(height / 1440.0);
        return (
            (width * 150.0 / 2560.0).round() as i32,
            (height * 196.0 / 1440.0).round() as i32,
            (620.0 * unit).round() as i32,
            (150.0 * unit).round() as i32,
        );
    }
    if (rect.x, rect.y, rect.w, rect.h) == (28, 28, 420, 140) {
        let mut area = RECT::default();
        if unsafe {
            SystemParametersInfoW(
                SPI_GETWORKAREA,
                0,
                Some((&raw mut area).cast()),
                SYSTEM_PARAMETERS_INFO_UPDATE_FLAGS(0),
            )
        }
        .is_ok()
        {
            let width = area.right - area.left;
            let height = area.bottom - area.top;
            let pad = (width as f32 * 0.055).clamp(12.0 * s, 84.0 * s).round() as i32;
            return (
                area.left + pad,
                area.top + (height as f32 * 0.046).clamp(12.0 * s, 40.0 * s) as i32,
                (420.0 * s).round().min((width - 2 * pad).max(1) as f32) as i32,
                (128.0 * s).round().min((height - 48).max(1) as f32) as i32,
            );
        }
    }
    (
        (rect.x as f32 * s).round() as i32,
        (rect.y as f32 * s).round() as i32,
        ((rect.w as f32 * s).round() as i32).max(1),
        ((rect.h as f32 * s).round() as i32).max(1),
    )
}

fn create_clock_window(spec: ClockSpec) -> Result<ClockWindow> {
    let (x, y, w, h) = logical_rect_to_physical(&spec.rect, None);
    let hinstance = unsafe { HINSTANCE(GetModuleHandleW(None)?.0) };
    let class_name = wide(CLOCK_WINDOW_CLASS);
    let title = wide("Aevora Native Clock");
    let hwnd = unsafe {
        CreateWindowExW(
            WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT,
            PCWSTR(class_name.as_ptr()),
            PCWSTR(title.as_ptr()),
            WS_POPUP,
            x,
            y,
            w,
            h,
            None,
            None,
            Some(hinstance),
            None,
        )?
    };
    unsafe {
        let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), 255, LWA_COLORKEY | LWA_ALPHA);
    }
    Ok(ClockWindow {
        spec,
        hwnd,
        target: None,
        timer_active: false,
        shown: false,
        rendered: false,
    })
}

fn destroy_clock(clock: ClockWindow) {
    unsafe {
        let _ = KillTimer(Some(clock.hwnd), CLOCK_TIMER_ID);
        let _ = DestroyWindow(clock.hwnd);
    }
}

fn reconcile_host(host: &mut HostRuntime, revision: Option<u64>, specs: Vec<ClockSpec>) {
    if let Some(previous) = host.applied_revision
        && revision.is_none_or(|next| next < previous)
    {
        return;
    }
    host.applied_revision = revision;
    host.requested_count = specs.len();
    let wanted: HashMap<String, ClockSpec> = specs
        .into_iter()
        .map(|spec| (spec.instance_id.clone(), spec))
        .collect();

    // Remove windows whose instance disappeared or became disabled.
    let obsolete: Vec<(isize, String)> = host
        .clocks
        .iter()
        .filter(|(_, clock)| !wanted.contains_key(&clock.spec.instance_id))
        .map(|(key, clock)| (*key, clock.spec.instance_id.clone()))
        .collect();
    for (key, _) in obsolete {
        if let Some(clock) = host.clocks.remove(&key) {
            destroy_clock(clock);
        }
    }

    if wanted.is_empty() {
        host.graphics = None;
        crate::native_ui::publish_clock_ready(false);
        return;
    }
    if host.graphics.is_none() {
        match Graphics::new() {
            Ok(graphics) => host.graphics = Some(graphics),
            Err(error) => {
                log::error!("native_ui: failed to initialize shared graphics: {error}");
                crate::native_ui::publish_clock_ready(false);
                return;
            }
        }
    }

    // Create or update wanted instances.
    for (instance_id, spec) in wanted {
        let existing_key = host
            .clocks
            .iter()
            .find(|(_, clock)| clock.spec.instance_id == instance_id)
            .map(|(key, _)| *key);
        match existing_key {
            None => match create_clock_window(spec) {
                Ok(clock) => {
                    let key = clock.hwnd.0 as isize;
                    host.clocks.insert(key, clock);
                }
                Err(err) => {
                    log::error!("native_ui: failed to create clock window {instance_id}: {err}");
                }
            },
            Some(key) => {
                if let Some(clock) = host.clocks.get_mut(&key) {
                    let previous = clock.spec.clone();
                    if previous != spec {
                        let rect_changed = previous.rect != spec.rect;
                        let settings_changed = previous.settings != spec.settings;
                        clock.spec = spec;
                        if rect_changed {
                            let (x, y, w, h) =
                                logical_rect_to_physical(&clock.spec.rect, Some(clock.hwnd));
                            unsafe {
                                let _ = SetWindowPos(
                                    clock.hwnd,
                                    None,
                                    x,
                                    y,
                                    w,
                                    h,
                                    SWP_NOACTIVATE | SWP_NOZORDER,
                                );
                            }
                        }
                        if rect_changed || settings_changed {
                            clock.target = None;
                            unsafe {
                                let _ = InvalidateRect(Some(clock.hwnd), None, false);
                            }
                        }
                        if clock.timer_active {
                            unsafe {
                                let _ = KillTimer(Some(clock.hwnd), CLOCK_TIMER_ID);
                            }
                            clock.timer_active = false;
                        }
                    }
                }
            }
        }
    }
    apply_visibility(host);
    publish_render_status(host);
}

fn publish_render_status(host: &HostRuntime) {
    let ready = host.requested_count > 0
        && host.clocks.len() == host.requested_count
        && host.clocks.values().all(|clock| clock.rendered);
    crate::native_ui::publish_clock_ready(ready);
}

fn apply_visibility(host: &mut HostRuntime) {
    let visibility = host.visibility;
    let session_locked = host.session_locked;
    let render = should_render(visibility, session_locked);
    let keys: Vec<isize> = host.clocks.keys().copied().collect();
    for key in keys {
        let Some(clock) = host.clocks.get_mut(&key) else {
            continue;
        };
        if render {
            if !clock.shown {
                unsafe {
                    let _ = SetWindowPos(
                        clock.hwnd,
                        Some(HWND_BOTTOM),
                        0,
                        0,
                        0,
                        0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW,
                    );
                }
                clock.shown = true;
            }
            unsafe {
                let _ = InvalidateRect(Some(clock.hwnd), None, false);
            }
            if !clock.timer_active {
                schedule_clock_timer(clock.hwnd, clock.spec.settings.show_seconds);
                clock.timer_active = true;
            }
        } else {
            if clock.shown {
                unsafe {
                    let _ = ShowWindow(clock.hwnd, SW_HIDE);
                }
                clock.shown = false;
            }
            if clock.timer_active {
                unsafe {
                    let _ = KillTimer(Some(clock.hwnd), CLOCK_TIMER_ID);
                }
                clock.timer_active = false;
            }
            clock.target = None;
        }
    }
}

fn schedule_clock_timer(hwnd: HWND, show_seconds: bool) {
    let ms = clock::local_parts().ms_to_next_tick(show_seconds);
    unsafe {
        let _ = SetTimer(Some(hwnd), CLOCK_TIMER_ID, ms, None);
    }
}

fn format_with_fallback(
    graphics: &Graphics,
    family: &str,
    sizes_px: f32,
    weight: DWRITE_FONT_WEIGHT,
    align: DWRITE_TEXT_ALIGNMENT,
) -> Result<IDWriteTextFormat> {
    match graphics.create_text_format(family, sizes_px, weight, align) {
        Ok(format) => Ok(format),
        Err(_) => graphics.create_text_format("Segoe UI", sizes_px, weight, align),
    }
}

fn draw_clock_scene(
    graphics: &Graphics,
    rt: &ID2D1RenderTarget,
    width: f32,
    height: f32,
    scale: f32,
    settings: &ClockSettings,
    signature: bool,
) {
    let (Ok(time_brush), Ok(date_brush), Ok(accent_brush)) = (unsafe {
        (
            rt.CreateSolidColorBrush(
                &graphics::color(
                    settings.time_color[0],
                    settings.time_color[1],
                    settings.time_color[2],
                    settings.time_color[3],
                ),
                None,
            ),
            rt.CreateSolidColorBrush(
                &graphics::color(
                    settings.date_color[0],
                    settings.date_color[1],
                    settings.date_color[2],
                    settings.date_color[3],
                ),
                None,
            ),
            rt.CreateSolidColorBrush(
                &graphics::color(
                    settings.accent_color[0],
                    settings.accent_color[1],
                    settings.accent_color[2],
                    settings.accent_color[3],
                ),
                None,
            ),
        )
    }) else {
        return;
    };

    let parts = clock::local_parts();
    let locale = crate::state::FULL_STATE.load().locale().clone();
    let time_text = parts.time_text(settings);
    let date_text = parts.date_text_with(settings, &locale);
    let time_size = settings.time_size * scale;
    let date_size = settings.date_size * scale;
    let align = match settings.alignment {
        1 => DWRITE_TEXT_ALIGNMENT_CENTER,
        2 => DWRITE_TEXT_ALIGNMENT_TRAILING,
        _ => DWRITE_TEXT_ALIGNMENT_LEADING,
    };
    let family = if settings.font_family.trim().is_empty() {
        "Segoe UI Variable Display"
    } else {
        settings.font_family.as_str()
    };

    // Fit the Classic stack vertically if a user-specified rect is smaller.
    let natural_h = time_size * 1.02 + 9.0 * scale + date_size * 1.35;
    let fit = if !signature && natural_h > height && natural_h > 0.0 {
        height / natural_h
    } else {
        1.0
    };
    let time_size = time_size * fit;
    let date_size = date_size * fit;
    let gap = 9.0 * scale * fit;

    let time_rect = D2D_RECT_F {
        left: 0.0,
        top: 0.0,
        right: width,
        bottom: (time_size * 1.08 + 4.0 * scale).min(height),
    };
    // Wallpaper-direct: transparent black background is the layered color key.
    unsafe {
        let [r, g, b, _] = settings.background_color;
        rt.Clear(Some(&graphics::color(r, g, b, 1.0)));
        if let Ok(time_fmt) = format_with_fallback(
            graphics,
            family,
            time_size,
            DWRITE_FONT_WEIGHT(settings.time_weight as i32),
            align,
        ) {
            let units: Vec<u16> = time_text.encode_utf16().collect();
            rt.DrawText(
                &units,
                &time_fmt,
                &time_rect,
                &time_brush,
                D2D1_DRAW_TEXT_OPTIONS_CLIP,
                DWRITE_MEASURING_MODE_NATURAL,
            );
        }

        if settings.show_date {
            // Reference: time cap ~57 CSS, 20 CSS gap, date row ~26 CSS high with a
            // 2px red bar spanning the date row; the whole block ends at ~266 CSS.
            let date_top = if signature {
                time_size * 1.04 + 5.0 * scale
            } else {
                time_size * 1.02 + gap
            };
            let bar_w = (2.0 * scale * fit).max(1.0);
            let bar_top = if signature {
                date_top + date_size * 0.02
            } else {
                date_top + date_size * 0.08
            };
            let bar_bottom = if signature {
                (date_top + date_size * 1.42).min(height)
            } else {
                (date_top + date_size * 1.35).min(height)
            };
            let leading_margin = (if signature && settings.show_accent {
                12.0
            } else if signature {
                0.0
            } else {
                18.0
            }) * scale
                * fit;
            let date_rect = D2D_RECT_F {
                left: if settings.alignment == 0 {
                    leading_margin
                } else {
                    0.0
                },
                top: date_top,
                right: if settings.alignment == 2 {
                    (width - bar_w * 4.0).max(0.0)
                } else {
                    width
                },
                bottom: height,
            };
            if settings.show_accent {
                if settings.alignment == 1 {
                    let line_w = (34.0 * scale * fit).min(width * 0.4);
                    let line_h = (2.0 * scale * fit).max(1.0);
                    let x = (width - line_w) / 2.0;
                    let y = (date_top - 4.0 * scale * fit).max(time_size * 1.02);
                    graphics::fill_rect(rt, x, y, x + line_w, y + line_h, &accent_brush);
                } else if settings.alignment == 2 {
                    let x = (width - bar_w * 2.0).max(0.0);
                    graphics::fill_rect(rt, x, bar_top, x + bar_w, bar_bottom, &accent_brush);
                } else {
                    graphics::fill_rect(rt, 0.0, bar_top, bar_w, bar_bottom, &accent_brush);
                }
            }
            if let Ok(date_fmt) =
                format_with_fallback(graphics, family, date_size, DWRITE_FONT_WEIGHT(400), align)
            {
                let units: Vec<u16> = date_text.encode_utf16().collect();
                rt.DrawText(
                    &units,
                    &date_fmt,
                    &date_rect,
                    &date_brush,
                    D2D1_DRAW_TEXT_OPTIONS_CLIP,
                    DWRITE_MEASURING_MODE_NATURAL,
                );
            }
        }
    }
}

fn paint_clock(hwnd: HWND) {
    unsafe {
        let mut ps = PAINTSTRUCT::default();
        let _ = BeginPaint(hwnd, &mut ps);
        let _ = EndPaint(hwnd, &ps);
    }
    let mut rc = RECT::default();
    unsafe {
        let _ = GetClientRect(hwnd, &mut rc);
    }
    let width = (rc.right - rc.left).max(1) as f32;
    let height = (rc.bottom - rc.top).max(1) as f32;
    let key = hwnd.0 as isize;
    let scale = dpi_scale(Some(hwnd));

    HOST.with(|cell| {
        let Ok(mut borrowed) = cell.try_borrow_mut() else {
            // Show/resize can dispatch WM_PAINT synchronously during reconciliation.
            unsafe {
                let _ = InvalidateRect(Some(hwnd), None, false);
            }
            return;
        };
        let Some(host) = borrowed.as_mut() else {
            return;
        };
        if !should_render(host.visibility, host.session_locked) {
            return;
        }
        let Some(graphics) = host.graphics.as_ref() else {
            return;
        };
        let Some(clock) = host.clocks.get_mut(&key) else {
            return;
        };
        if clock.target.is_none() {
            match graphics.create_target(hwnd, width as u32, height as u32) {
                Ok(target) => clock.target = Some(target),
                Err(error) => {
                    clock.rendered = false;
                    log::error!("native_ui: clock render target failed: {error}");
                    publish_render_status(host);
                    return;
                }
            }
        }
        let Some(target) = clock.target.as_ref() else {
            return;
        };
        unsafe {
            // The client rect and every draw metric are already physical pixels
            // (scaled by `dpi_scale`). Direct2D render targets default to the
            // system DPI, which would scale the scene a second time at 125-200%
            // and push the date line out of the window. Pin 1 DIP to 1 pixel.
            target.SetDpi(96.0, 96.0);
            target.BeginDraw();
            let signature = clock.spec.rect == clock::SIGNATURE_RECT;
            // Signature geometry is resolution-relative; the host scale is in
            // physical pixels already (SetDpi pins 1 DIP = 1 px above).
            let scale = if signature { height / 150.0 } else { scale };
            draw_clock_scene(
                graphics,
                target,
                width,
                height,
                scale,
                &clock.spec.settings,
                signature,
            );
            match target.EndDraw(None, None) {
                Ok(()) => clock.rendered = true,
                Err(error) => {
                    clock.rendered = false;
                    clock.target = None;
                    log::error!("native_ui: clock draw failed: {error}");
                    // Let the next normal clock tick rebuild the target;
                    // repeated device failures must not cause a busy paint loop.
                }
            }
        }
        publish_render_status(host);
    });
}

unsafe extern "system" fn clock_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    unsafe {
        match msg {
            WM_NCHITTEST => LRESULT(HTTRANSPARENT as isize),
            WM_ERASEBKGND => LRESULT(1),
            WM_PAINT => {
                paint_clock(hwnd);
                LRESULT(0)
            }
            WM_TIMER => {
                if wparam.0 == CLOCK_TIMER_ID {
                    HOST.with(|cell| {
                        if let Some(host) = cell.borrow().as_ref()
                            && let Some(clock) = host.clocks.get(&(hwnd.0 as isize))
                        {
                            let _ = InvalidateRect(Some(hwnd), None, false);
                            schedule_clock_timer(hwnd, clock.spec.settings.show_seconds);
                        }
                    });
                }
                LRESULT(0)
            }
            WM_DPICHANGED => {
                let suggested = lparam.0 as *const RECT;
                if !suggested.is_null() {
                    let r = *suggested;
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
                HOST.with(|cell| {
                    if let Ok(mut borrowed) = cell.try_borrow_mut()
                        && let Some(clock) = borrowed
                            .as_mut()
                            .and_then(|host| host.clocks.get_mut(&(hwnd.0 as isize)))
                    {
                        clock.target = None;
                        if clock.timer_active {
                            let _ = KillTimer(Some(hwnd), CLOCK_TIMER_ID);
                            clock.timer_active = false;
                        }
                    }
                });
                let _ = InvalidateRect(Some(hwnd), None, false);
                LRESULT(0)
            }
            WM_DISPLAYCHANGE => {
                let _ = InvalidateRect(Some(hwnd), None, false);
                LRESULT(0)
            }
            _ => DefWindowProcW(hwnd, msg, wparam, lparam),
        }
    }
}

unsafe extern "system" fn control_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    unsafe {
        match msg {
            WM_NATIVE_UI_WAKE => {
                drain_commands();
                LRESULT(0)
            }
            WM_WTSSESSION_CHANGE => {
                let locked = match wparam.0 as u32 {
                    WTS_SESSION_LOCK => Some(true),
                    WTS_SESSION_UNLOCK => Some(false),
                    _ => None,
                };
                if let Some(locked) = locked {
                    HOST.with(|cell| {
                        if let Some(host) = cell.borrow_mut().as_mut() {
                            host.session_locked = locked;
                            apply_visibility(host);
                        }
                    });
                }
                LRESULT(0)
            }
            WM_DISPLAYCHANGE => {
                HOST.with(|cell| {
                    if let Some(host) = cell.borrow_mut().as_mut() {
                        apply_visibility(host);
                    }
                });
                LRESULT(0)
            }
            WM_CLOSE => {
                let _ = DestroyWindow(hwnd);
                LRESULT(0)
            }
            WM_DESTROY => {
                PostQuitMessage(0);
                LRESULT(0)
            }
            _ => DefWindowProcW(hwnd, msg, wparam, lparam),
        }
    }
}
