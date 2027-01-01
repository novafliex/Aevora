use std::{
    collections::HashSet,
    path::PathBuf,
    time::{Duration, Instant},
};

use seelen_core::{
    handlers::SeelenEvent,
    state::WegItemData,
    system_state::{SysTrayIcon, WegActivation, WindowIdentity},
};

use super::cli::{get_windows_for_item, item_executables};

use crate::{
    app::emit_to_webviews,
    error::Result,
    platform::{
        shell,
        window::{Window, WindowState},
    },
    state::WEG_ITEMS_MANAGER,
    system_modules::{
        apps::{SEEN_APP_WINDOWS, UserAppsManager},
        start::StartMenuManager,
        system_tray::SystemTrayManager,
    },
    widgets::permissions::{WidgetPerm, request_widget_permission},
    windows_api::{WindowsApi, msix::MsixAppsManager},
};

fn normalized(path: &str) -> String {
    path.trim().to_lowercase().replace('\\', "/")
}

fn large_enough(left: i32, top: i32, right: i32, bottom: i32) -> bool {
    i64::from(right) - i64::from(left) >= 400 && i64::from(bottom) - i64::from(top) >= 300
}

/// Maximum time granted to a posted show request to become a real, non-minimized window.
const REVEAL_VISIBLE_TIMEOUT: Duration = Duration::from_millis(250);
/// Interval between real-state checks while a reveal is being confirmed (bounded, one-shot).
const REVEAL_CONFIRM_STEP: Duration = Duration::from_millis(5);
/// Time granted to the fallback activation to make the window foreground.
const FOREGROUND_CONFIRM_TIMEOUT: Duration = Duration::from_millis(40);
const FOREGROUND_CONFIRM_STEP: Duration = Duration::from_millis(2);

#[derive(Default)]
struct HiddenWindows {
    matched: Option<WindowIdentity>,
    shown: Vec<WindowIdentity>,
}

/// Bounded wait for a real window state change. Never runs indefinitely.
fn wait_until(mut ready: impl FnMut() -> bool, timeout: Duration, step: Duration) -> bool {
    let deadline = Instant::now() + timeout;
    loop {
        if ready() {
            return true;
        }
        if Instant::now() >= deadline {
            return false;
        }
        std::thread::sleep(step);
    }
}

/// The window is already visible at this point. Request real foreground activation and
/// verify it; if Windows denies it, fall back to Alt+Tab-style activation and check again.
fn activate_revealed_window(window: &Window, id: &WindowIdentity) -> bool {
    if window.focus().is_ok() {
        return true;
    }
    slu_utils::windows::switch_to_window(window.handle());
    if wait_until(
        || window.is_focused(),
        FOREGROUND_CONFIRM_TIMEOUT,
        FOREGROUND_CONFIRM_STEP,
    ) {
        return true;
    }
    log::warn!("Revealed window {id} did not become the foreground window");
    false
}

/// A window can be evidence of residency even if it is not safe to show it.
fn reveal_hidden_windows(paths: &HashSet<String>) -> Result<HiddenWindows> {
    let seen = SEEN_APP_WINDOWS
        .lock()
        .map_err(|_| "Window cache unavailable")?
        .clone();
    let mut result = HiddenWindows::default();
    if seen.is_empty() || paths.is_empty() {
        return Ok(result);
    }
    for window in Window::enumerate()? {
        let Some(&id) = seen.get(&window.handle()) else {
            continue;
        };
        if window.is_visible() || window.id() != id || id.pid == 0 {
            continue;
        }
        let Ok(path) = window.exe_path() else {
            continue;
        };
        if !paths.contains(&normalized(&path.to_string_lossy())) {
            continue;
        }
        result.matched = Some(id);
        if window.is_desktop()
            || window.is_uac_prompt()
            || !window.is_user_app_window()
            || window.title().trim().is_empty()
        {
            continue;
        }
        let Ok(rect) = window.inner_rect() else {
            continue;
        };
        if !large_enough(rect.left, rect.top, rect.right, rect.bottom)
            || window.is_visible()
            || window.id() != id
        {
            continue;
        }
        // ShowWindowAsync never waits on the target app's UI thread; a busy app must not stall
        // the dock's IPC handler. But the show must be confirmed before focus is requested:
        // focusing a still-hidden window fails or activates it out of order, leaving the app
        // visible yet not properly interactive until a real minimize/restore cycle fixes it.
        match window.set_state_async(WindowState::Shown) {
            Ok(()) => {
                if !wait_until(
                    || window.is_visible(),
                    REVEAL_VISIBLE_TIMEOUT,
                    REVEAL_CONFIRM_STEP,
                ) {
                    log::warn!("Hidden window {id} did not become visible in time");
                    continue;
                }
                if window.is_minimized() {
                    let _ = window.unminimize();
                    let _ = wait_until(
                        || !window.is_minimized(),
                        REVEAL_VISIBLE_TIMEOUT,
                        REVEAL_CONFIRM_STEP,
                    );
                }
                activate_revealed_window(&window, &id);
                result.shown.push(id);
            }
            Err(error) => log::warn!("Failed to show hidden window {id}: {error}"),
        }
    }
    Ok(result)
}

impl crate::tauri_handlers::Handlers {
    pub fn weg_close_app(webview: tauri::WebviewWindow, id: WindowIdentity) -> Result<()> {
        request_widget_permission(&webview, WidgetPerm::ManageAppWindows)?;
        Window::try_from(&id)?.close()
    }

    pub fn weg_kill_app(webview: tauri::WebviewWindow, id: WindowIdentity) -> Result<()> {
        request_widget_permission(&webview, WidgetPerm::KillProcesses)?;
        // validated so a reused handle can't make it kill another process
        Window::try_from(&id)?.process().kill()
    }

    pub fn weg_toggle_window_state(
        webview: tauri::WebviewWindow,
        id: WindowIdentity,
        was_focused: bool,
    ) -> Result<()> {
        request_widget_permission(&webview, WidgetPerm::ManageAppWindows)?;
        let window = Window::try_from(&id)?;
        // was_focused is intented to know if the window was focused before click on the dock item
        // on click the items makes the dock being focused.
        if was_focused {
            window.set_state_async(WindowState::Minimized)?;
        } else {
            window.unminimize()?;
            window.focus()?;
        }
        Ok(())
    }

    /// Applications that hide to the system tray (WeChat, QQ Music...) keep their main window
    /// alive but hidden, and most of them ignore a second start. This shows the windows the
    /// application is hiding, so the dock can bring them back.
    ///
    /// Only windows the user has already seen as application windows are shown. Applications
    /// also keep internal helper windows hidden (e.g. WeChat's tray message window), those look
    /// like main windows to the OS and must never be shown.
    pub fn weg_reveal_hidden_windows(webview: tauri::WebviewWindow, exe: PathBuf) -> Result<usize> {
        request_widget_permission(&webview, WidgetPerm::ManageAppWindows)?;
        let paths = HashSet::from([normalized(&exe.to_string_lossy())]);
        Ok(reveal_hidden_windows(&paths)?.shown.len())
    }

    /// A missing renderer icon, a timeout and a failed IPC are not proof of exit.
    /// Reconcile against the native snapshot, including owners the renderer last saw.
    pub fn weg_resolve_activation(
        webview: tauri::WebviewWindow,
        item: WegItemData,
        tray: Vec<SysTrayIcon>,
        owners: Vec<(String, Option<WindowIdentity>)>,
    ) -> Result<WegActivation> {
        request_widget_permission(&webview, WidgetPerm::ManageAppWindows)?;
        let mut paths = item_executables(&item);
        paths.extend(
            tray.iter()
                .map(|icon| normalized(&icon.executable_path.to_string_lossy())),
        );
        paths.extend(owners.iter().map(|(path, _)| normalized(path)));
        paths.retain(|path| path.ends_with(".exe"));
        if paths.is_empty() {
            if let Some(umid) = item.umid.as_ref().filter(|id| id.contains('!')) {
                if let Some(path) = MsixAppsManager::instance().get_app_path(umid)? {
                    paths.insert(normalized(&path.to_string_lossy()));
                }
            } else if item
                .path
                .extension()
                .is_some_and(|ext| ext.eq_ignore_ascii_case("lnk"))
            {
                let (target, ..) = WindowsApi::resolve_lnk_target(&item.path)?;
                paths.insert(normalized(&target.to_string_lossy()));
            }
        }
        // Browser background endpoints and the Windows shell are not activation endpoints.
        paths.retain(|path| {
            path.ends_with(".exe")
                && !matches!(
                    path.rsplit('/').next(),
                    Some("chrome.exe" | "msedge.exe" | "explorer.exe")
                )
        });
        let windows = UserAppsManager::instance().interactable_windows.to_vec();
        if let Some(window) = get_windows_for_item(&item, &paths, &windows)
            .into_iter()
            .filter(|w| Window::try_from(&w.id).is_ok_and(|window| window.is_visible()))
            .max_by_key(|w| w.last_foreground_at)
        {
            return Ok(WegActivation::Visible { id: window.id });
        }
        let hidden = reveal_hidden_windows(&paths)?;
        if let Some(&id) = hidden.shown.first() {
            return Ok(WegActivation::Revealed { id });
        }
        let icons: Vec<_> = SystemTrayManager::instance()
            .icons()
            .into_iter()
            .filter(|icon| paths.contains(&normalized(&icon.executable_path.to_string_lossy())))
            .collect();
        if !icons.is_empty() {
            return Ok(WegActivation::Tray { icons });
        }
        if let Some(id) = hidden.matched {
            return Ok(WegActivation::Resident {
                pid: id.pid,
                id: Some(id),
            });
        }
        for icon in &tray {
            let Some(id) = icon.window_handle else {
                return Ok(WegActivation::Unknown);
            };
            if id.pid == 0 {
                return Ok(WegActivation::Unknown);
            }
            if Window::try_from(&id).is_ok() {
                return Ok(WegActivation::Resident {
                    pid: id.pid,
                    id: Some(id),
                });
            }
        }
        if paths.is_empty() {
            return Ok(if tray.is_empty() {
                WegActivation::Absent
            } else {
                WegActivation::Unknown
            });
        }
        let mut seen_owners: Vec<WindowIdentity> = tray
            .iter()
            .filter_map(|icon| icon.window_handle)
            .chain(owners.iter().filter_map(|(_, owner)| *owner))
            .collect();
        seen_owners.sort_by_key(|id| (id.pid, id.handle, id.process_created_at));
        seen_owners.dedup();
        match super::imp::resident_process(&paths, &seen_owners)? {
            Some(pid) => Ok(WegActivation::Resident { pid, id: None }),
            None => Ok(WegActivation::Absent),
        }
    }

    pub fn weg_pin_item(
        webview: tauri::WebviewWindow,
        path: PathBuf,
        umid: Option<String>,
    ) -> Result<()> {
        request_widget_permission(&webview, WidgetPerm::ModifyConfiguration)?;

        // packaged apps have no path, only the umid
        let (umid, display_name) = if path.as_os_str().is_empty() {
            let umid = umid.ok_or("Invalid path")?;
            let display_name = StartMenuManager::instance()
                .get_by_file_umid(&umid)
                .map(|item| item.display_name.clone())
                .unwrap_or_else(|| umid.clone());
            (Some(umid), display_name)
        } else {
            if !path.exists() || path.is_dir() {
                return Err("Invalid path".into());
            }
            let umid = umid.or_else(|| shell::file_app_id(&path).ok());
            let display_name = shell::file_display_name(&path).unwrap_or_else(|_| {
                path.file_stem()
                    .map(|s| s.to_string_lossy().to_string())
                    .unwrap_or_else(|| "Unknown".to_string())
            });
            (umid, display_name)
        };

        let item = WegItemData {
            id: uuid::Uuid::new_v4(),
            display_name,
            umid,
            path,
            pinned: true,
            prevent_pinning: false,
            relaunch: None,
        };

        emit_to_webviews(SeelenEvent::WegAddItem, &item);
        Ok(())
    }

    pub fn weg_import_pinned_taskbar_items(webview: tauri::WebviewWindow) -> Result<usize> {
        request_widget_permission(&webview, WidgetPerm::ModifyConfiguration)?;
        let count = WEG_ITEMS_MANAGER.import_from_windows_taskbar()?;

        // Emit event to notify all webviews about the updated items
        if count > 0 {
            let items = WEG_ITEMS_MANAGER.get();
            emit_to_webviews(SeelenEvent::WegItemsChanged, items);
        }

        Ok(count)
    }
}

#[cfg(test)]
mod tests {
    use super::{Duration, Instant, REVEAL_VISIBLE_TIMEOUT, large_enough, wait_until};

    #[test]
    fn wait_until_returns_as_soon_as_the_state_is_ready() {
        let mut checks = 0;
        let ready = wait_until(
            || {
                checks += 1;
                checks >= 2
            },
            Duration::from_millis(100),
            Duration::from_millis(1),
        );
        assert!(ready);
        assert_eq!(checks, 2);
    }

    #[test]
    fn wait_until_never_runs_past_its_deadline() {
        let started = Instant::now();
        let ready = wait_until(
            || false,
            Duration::from_millis(15),
            Duration::from_millis(1),
        );
        assert!(!ready);
        assert!(started.elapsed() < Duration::from_millis(250));
    }

    #[test]
    fn reveal_confirmation_window_stays_short() {
        assert!(REVEAL_VISIBLE_TIMEOUT <= Duration::from_millis(500));
    }

    #[test]
    fn large_enough_rejects_small_helper_windows() {
        assert!(large_enough(0, 0, 400, 300));
        assert!(!large_enough(0, 0, 399, 300));
        assert!(!large_enough(0, 0, 400, 299));
    }
}
