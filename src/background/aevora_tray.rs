//! Tray-resident desktop switcher.
//!
//! Aevora idles in the Windows notification area and does not touch the desktop
//! on startup: the default state is the native Windows desktop, with the Aevora
//! desktop (widgets, dock, wallpapers, native host) suspended. The user can
//! switch between the native desktop and the Aevora desktop from the tray icon
//! menu at any time, or exit Aevora from there.
//!
//! The state is in-memory only: no setting, layout or state file is written, so
//! existing user configuration stays untouched. Every `is_aevora_desktop_active()`
//! gate around the native taskbar hide/restore and widget deployment checks this
//! module, making the tray icon the single source of truth for the active desktop.

use std::sync::{
    Mutex,
    atomic::{AtomicBool, Ordering},
};

#[path = "desktop_switch.rs"]
mod desktop_switch;
use desktop_switch::{DesktopSwitchState, SwitchError};

use crate::error::{Result, ResultLogExt};

static AEVORA_DESKTOP_ACTIVE: AtomicBool = AtomicBool::new(false);
static DESKTOP_EXITING: AtomicBool = AtomicBool::new(false);
static DESKTOP_SWITCH: Mutex<DesktopSwitchState> = Mutex::new(DesktopSwitchState::new());

/// Whether the Aevora desktop is active (`false` = native Windows desktop, the
/// default while Aevora idles in the notification area).
pub fn is_aevora_desktop_active() -> bool {
    !DESKTOP_EXITING.load(Ordering::Acquire) && AEVORA_DESKTOP_ACTIVE.load(Ordering::Acquire)
}

/// Stop accepting new taskbar-hide intents before the service stop ACK
/// handshake begins; do not block Tauri's main exit callback on a transition.
pub fn begin_exit() {
    DESKTOP_EXITING.store(true, Ordering::Release);
    AEVORA_DESKTOP_ACTIVE.store(false, Ordering::Release);
}

/// Switches the active desktop: `true` shows the Aevora desktop (hides the
/// native taskbar and resumes widgets/native host), `false` restores the native
/// Windows desktop (suspends widgets/native host and shows the native taskbar).
///
/// No-op when the requested state is already active.
pub fn set_aevora_desktop(active: bool) -> Result<()> {
    let mut switch = DESKTOP_SWITCH
        .lock()
        .unwrap_or_else(|error| error.into_inner());
    if DESKTOP_EXITING.load(Ordering::Acquire) {
        return Err("Aevora is exiting".into());
    }
    let result = switch.transition(
        &AEVORA_DESKTOP_ACTIVE,
        active,
        || -> Result<()> {
            crate::aevora_desktop::load_layout();
            if crate::state::FULL_STATE.load().is_weg_enabled() {
                crate::widgets::weg::SeelenWeg::hide_native_taskbar()?;
            } else {
                // No Dock: keep a usable native Windows taskbar.
                crate::widgets::weg::SeelenWeg::restore_native_taskbar()?;
            }
            if DESKTOP_EXITING.load(Ordering::Acquire) {
                return Err("Aevora is exiting".into());
            }
            crate::widgets::manager::WIDGET_MANAGER.resume_all()?;
            Ok(())
        },
        || {
            crate::widgets::manager::WIDGET_MANAGER.suspend_all();
            crate::widgets::weg::SeelenWeg::restore_native_taskbar()
        },
    );
    drop(switch);
    #[cfg(windows)]
    imp::notify_state_changed();
    match result {
        Ok(changed) => {
            if changed {
                crate::desktop_template::remember(active);
                log::info!(
                    "Desktop switched: {}",
                    if active { "Aevora" } else { "Windows" }
                );
                crate::cli::shortcuts::sync_for_desktop().log_error();
                if active {
                    crate::native_ui::schedule_classic_layout_adoption();
                }
            }
            Ok(())
        }
        Err(SwitchError::Restore(error)) => Err(error),
        Err(SwitchError::Activate { cause, rollback }) => {
            if let Some(rollback) = rollback {
                return Err(format!("Aevora activation failed: {cause}; Windows taskbar recovery also failed: {rollback}").into());
            }
            Err(cause)
        }
    }
}

/// Starts the tray icon message loop on its own thread. Idempotent; safe to call
/// after startup. Keeps the native Windows desktop active by default.
pub fn start() -> Result<()> {
    #[cfg(windows)]
    imp::start()?;
    Ok(())
}

/// Removes the tray icon and stops the message loop (app exit cleanup).
pub fn shutdown() {
    begin_exit();
    #[cfg(windows)]
    imp::shutdown();
}

#[cfg(windows)]
mod imp {
    use std::cell::RefCell;
    use std::sync::atomic::{AtomicIsize, Ordering};

    use slu_utils::windows::WindowsString;
    use windows::Win32::{
        Foundation::{HWND, LPARAM, LRESULT, POINT, WPARAM},
        UI::{
            Shell::{
                NIF_ICON, NIF_MESSAGE, NIF_TIP, NIM_ADD, NIM_DELETE, NIM_MODIFY, NOTIFYICONDATAW,
                Shell_NotifyIconW,
            },
            WindowsAndMessaging::{
                AppendMenuW, CreatePopupMenu, CreateWindowExW, DefWindowProcW, DestroyMenu,
                DispatchMessageW, GetCursorPos, GetMessageW, HICON, IDI_APPLICATION, LoadIconW,
                MF_CHECKED, MF_SEPARATOR, MF_STRING, MSG, PostMessageW, PostQuitMessage,
                RegisterClassW, RegisterWindowMessageW, SetForegroundWindow, TPM_BOTTOMALIGN,
                TPM_RETURNCMD, TPM_RIGHTBUTTON, TrackPopupMenu, TranslateMessage, WINDOW_EX_STYLE,
                WINDOW_STYLE, WM_APP, WM_CLOSE, WM_LBUTTONUP, WM_NULL, WM_RBUTTONUP, WNDCLASSW,
            },
        },
    };
    use windows_core::{PCWSTR, w};

    use crate::{
        error::{Result, ResultLogExt},
        windows_api::WindowsApi,
    };

    /// Callback message sent by the shell to our hidden window for the tray icon.
    const WM_TRAY_CALLBACK: u32 = WM_APP + 201;
    /// Tray icon identifier inside our window.
    const TRAY_ICON_ID: u32 = 1;
    /// Resource id of the app icon embedded by tauri-build.
    const APP_ICON_RESOURCE_ID: usize = 32512;

    const MENU_USE_AEVORA: usize = 1;
    const MENU_USE_WINDOWS: usize = 2;
    const MENU_OPEN_SETTINGS: usize = 3;
    const MENU_QUIT: usize = 4;
    const MENU_EDIT_DESKTOP: usize = 5;
    const MENU_ADD_COMPONENT: usize = 6;

    static TRAY_HWND: AtomicIsize = AtomicIsize::new(0);
    static TASKBAR_CREATED: std::sync::LazyLock<u32> =
        std::sync::LazyLock::new(|| unsafe { RegisterWindowMessageW(w!("TaskbarCreated")) });

    thread_local! {
        static ICON: RefCell<Option<HICON>> = const { RefCell::new(None) };
    }

    pub fn start() -> Result<()> {
        if TRAY_HWND.load(Ordering::Acquire) != 0 {
            return Ok(());
        }
        let (tx, rx) = std::sync::mpsc::channel::<Result<()>>();
        std::thread::Builder::new()
            .name("Aevora Tray".into())
            .spawn(move || {
                if let Err(err) = run_message_loop(&tx) {
                    log::error!("Tray message loop failed: {err:?}");
                    let _ = tx.send(Err(err));
                }
            })
            .map_err(|err| format!("Failed to spawn tray thread: {err}"))?;
        rx.recv()
            .map_err(|_| "Tray thread exited before initializing".to_string())?
    }

    /// Re-applies tooltip/state after a switch, from the tray thread only.
    pub fn notify_state_changed() {
        let hwnd = tray_hwnd();
        if !hwnd.is_invalid() {
            unsafe {
                PostMessageW(Some(hwnd), WM_TRAY_CALLBACK, WPARAM(0), LPARAM(0)).log_error();
            }
        }
    }

    pub fn shutdown() {
        let hwnd = tray_hwnd();
        if !hwnd.is_invalid() {
            unsafe {
                let _ = PostMessageW(Some(hwnd), WM_CLOSE, WPARAM(0), LPARAM(0));
            }
        }
    }

    fn tray_hwnd() -> HWND {
        let raw = TRAY_HWND.load(Ordering::Acquire);
        if raw == 0 {
            HWND::default()
        } else {
            HWND(raw as *mut _)
        }
    }

    fn run_message_loop(tx: &std::sync::mpsc::Sender<Result<()>>) -> Result<()> {
        unsafe {
            let class_name = w!("AevoraTrayWindow");
            let title = w!("Aevora Tray");
            let hinstance = crate::windows_api::WindowsApi::module_handle_w()?.into();

            let wnd_class = WNDCLASSW {
                lpfnWndProc: Some(window_proc),
                hInstance: hinstance,
                lpszClassName: class_name,
                ..Default::default()
            };
            RegisterClassW(&wnd_class);

            let hwnd = CreateWindowExW(
                WINDOW_EX_STYLE::default(),
                class_name,
                title,
                WINDOW_STYLE::default(),
                0,
                0,
                0,
                0,
                None,
                None,
                Some(hinstance),
                None,
            )?;
            TRAY_HWND.store(hwnd.0 as isize, Ordering::Release);

            // Explorer broadcasts TaskbarCreated when it restarts, and it normally runs
            // unelevated even when Aevora is elevated, so UIPI must let it through.
            if *TASKBAR_CREATED != 0 {
                let _ = windows::Win32::UI::WindowsAndMessaging::ChangeWindowMessageFilterEx(
                    hwnd,
                    *TASKBAR_CREATED,
                    windows::Win32::UI::WindowsAndMessaging::MSGFLT_ALLOW,
                    None,
                );
            }

            if !add_icon(hwnd) {
                let _ = tx.send(Err("Shell_NotifyIconW(NIM_ADD) failed".into()));
                return Ok(());
            }
            let _ = tx.send(Ok(()));

            let mut msg = MSG::default();
            while GetMessageW(&mut msg, None, 0, 0).into() {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }

            delete_icon(hwnd);
            TRAY_HWND.store(0, Ordering::Release);
        }
        Ok(())
    }

    fn load_app_icon() -> Option<HICON> {
        unsafe {
            let module = WindowsApi::module_handle_w().ok()?;
            // The resource id is a small integer, passed as an integer atom pointer.
            let icon = LoadIconW(
                Some(module.into()),
                PCWSTR(APP_ICON_RESOURCE_ID as *const u16),
            )
            .or_else(|_| LoadIconW(None, IDI_APPLICATION));
            icon.ok()
        }
    }

    fn tooltip() -> WindowsString {
        if super::is_aevora_desktop_active() {
            WindowsString::from_str(&t!("tray.tooltip_aevora"))
        } else {
            WindowsString::from_str(&t!("tray.tooltip_windows"))
        }
    }

    fn notify_data(hwnd: HWND, icon: Option<HICON>) -> NOTIFYICONDATAW {
        let tip = tooltip();
        let mut data = NOTIFYICONDATAW {
            cbSize: std::mem::size_of::<NOTIFYICONDATAW>() as u32,
            hWnd: hwnd,
            uID: TRAY_ICON_ID,
            uFlags: NIF_MESSAGE | NIF_TIP,
            uCallbackMessage: WM_TRAY_CALLBACK,
            ..Default::default()
        };
        let mut bytes = tip.inner;
        bytes.truncate(128);
        data.szTip[..bytes.len()].copy_from_slice(&bytes);
        if let Some(icon) = icon {
            data.uFlags |= NIF_ICON;
            data.hIcon = icon;
        }
        data
    }

    fn add_icon(hwnd: HWND) -> bool {
        let icon = load_app_icon();
        ICON.with(|cell| *cell.borrow_mut() = icon);
        let data = notify_data(hwnd, icon);
        unsafe { Shell_NotifyIconW(NIM_ADD, &data).as_bool() }
    }

    fn update_icon(hwnd: HWND) {
        let icon = ICON.with(|cell| *cell.borrow());
        let data = notify_data(hwnd, icon);
        if !unsafe { Shell_NotifyIconW(NIM_MODIFY, &data).as_bool() } {
            log::warn!("Shell_NotifyIconW(NIM_MODIFY) failed");
        }
    }

    fn delete_icon(hwnd: HWND) {
        let data = notify_data(hwnd, None);
        if !unsafe { Shell_NotifyIconW(NIM_DELETE, &data).as_bool() } {
            log::warn!("Shell_NotifyIconW(NIM_DELETE) failed");
        }
    }

    fn show_menu(hwnd: HWND) {
        let active = super::is_aevora_desktop_active();
        unsafe {
            let Ok(menu) = CreatePopupMenu() else {
                return;
            };
            let a = WindowsString::from_str(&t!("tray.use_aevora"));
            let w = WindowsString::from_str(&t!("tray.use_windows"));
            let zh = crate::state::FULL_STATE.load().locale().starts_with("zh");
            let edit = WindowsString::from_str(if zh { "编辑桌面" } else { "Edit desktop" });
            let add = WindowsString::from_str(if zh { "添加组件" } else { "Add component" });
            let settings = WindowsString::from_str(if zh {
                "Aevora 设置"
            } else {
                "Aevora settings"
            });
            let quit = WindowsString::from_str(&t!("tray.quit"));

            let a_flags = if active {
                MF_STRING | MF_CHECKED
            } else {
                MF_STRING
            };
            let w_flags = if active {
                MF_STRING
            } else {
                MF_STRING | MF_CHECKED
            };

            let _ = AppendMenuW(menu, a_flags, MENU_USE_AEVORA, a.as_pcwstr());
            let _ = AppendMenuW(menu, w_flags, MENU_USE_WINDOWS, w.as_pcwstr());
            let _ = AppendMenuW(menu, MF_SEPARATOR, 0, PCWSTR::null());
            if active {
                let _ = AppendMenuW(menu, MF_STRING, MENU_EDIT_DESKTOP, edit.as_pcwstr());
            }
            let _ = AppendMenuW(menu, MF_STRING, MENU_ADD_COMPONENT, add.as_pcwstr());
            let _ = AppendMenuW(menu, MF_STRING, MENU_OPEN_SETTINGS, settings.as_pcwstr());
            let _ = AppendMenuW(menu, MF_STRING, MENU_QUIT, quit.as_pcwstr());

            let mut point = POINT::default();
            let _ = GetCursorPos(&mut point);
            let _ = SetForegroundWindow(hwnd);
            let chosen = TrackPopupMenu(
                menu,
                TPM_RIGHTBUTTON | TPM_RETURNCMD | TPM_BOTTOMALIGN,
                point.x,
                point.y,
                Some(0),
                hwnd,
                None,
            );

            let _ = DestroyMenu(menu);
            let _ = PostMessageW(Some(hwnd), WM_NULL, WPARAM(0), LPARAM(0));

            match chosen.0 as usize {
                MENU_USE_AEVORA => super::set_aevora_desktop(true).log_error(),
                MENU_USE_WINDOWS => super::set_aevora_desktop(false).log_error(),
                MENU_EDIT_DESKTOP if super::is_aevora_desktop_active() => {
                    crate::aevora_desktop::start_edit_mode().log_error();
                }
                MENU_ADD_COMPONENT => {
                    crate::widgets::show_settings_at("/components#component-library").log_error()
                }
                MENU_OPEN_SETTINGS => crate::widgets::show_settings().log_error(),
                MENU_QUIT => crate::tauri_handlers::Handlers::app_exit(),
                _ => {}
            }
        }
    }

    unsafe extern "system" fn window_proc(
        hwnd: HWND,
        msg: u32,
        w_param: WPARAM,
        l_param: LPARAM,
    ) -> LRESULT {
        unsafe {
            if msg == *TASKBAR_CREATED {
                // Explorer restarted: our icon vanished with the old taskbar.
                if add_icon(hwnd) {
                    update_icon(hwnd);
                }
                return LRESULT(0);
            }
            if msg == WM_TRAY_CALLBACK {
                let event = l_param.0 as u32;
                if event == 0 {
                    // Posted from `set_aevora_desktop` on another thread: refresh the tooltip.
                    update_icon(hwnd);
                    return LRESULT(0);
                }
                match event {
                    // The NIF_MESSAGE callback passes the mouse message directly.
                    WM_LBUTTONUP | WM_RBUTTONUP => {
                        update_icon(hwnd);
                        show_menu(hwnd);
                        return LRESULT(0);
                    }
                    _ => return LRESULT(0),
                }
            }
            if msg == WM_CLOSE {
                PostQuitMessage(0);
                return LRESULT(0);
            }
            DefWindowProcW(hwnd, msg, w_param, l_param)
        }
    }
}
