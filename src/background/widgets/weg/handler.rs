use std::path::PathBuf;

use seelen_core::{handlers::SeelenEvent, state::WegItemData, system_state::WindowIdentity};

use crate::{
    app::emit_to_webviews,
    error::Result,
    platform::{
        shell,
        window::{Window, WindowState},
    },
    state::WEG_ITEMS_MANAGER,
    system_modules::start::StartMenuManager,
    widgets::permissions::{WidgetPerm, request_widget_permission},
};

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
        let wanted = exe.to_string_lossy().to_lowercase().replace('\\', "/");
        // Index the cached identities by handle so enumerating top-level windows only
        // inspects hidden windows the user has already seen. Checking every window's
        // executable path, title and rect on each dock click is O(all windows) and
        // opens a process handle for each one, which stalls the dock on busy desktops.
        let seen = crate::system_modules::apps::SEEN_APP_WINDOWS
            .lock()
            .map(|seen| {
                seen.iter()
                    .map(|identity| (identity.handle, *identity))
                    .collect::<std::collections::HashMap<_, _>>()
            })
            .unwrap_or_default();
        if seen.is_empty() {
            return Ok(0);
        }

        let mut candidates = Vec::new();
        for window in Window::enumerate()? {
            let Some(expected) = seen.get(&window.handle()) else {
                continue;
            };
            if window.is_visible() || window.is_desktop() || window.is_uac_prompt() {
                continue;
            }
            // Validate the full identity before touching the hidden window.
            if window.id() != *expected || !window.is_user_app_window() {
                continue;
            }
            let Ok(path) = window.exe_path() else {
                continue;
            };
            if path.to_string_lossy().to_lowercase().replace('\\', "/") != wanted {
                continue;
            }
            if window.title().trim().is_empty() {
                continue;
            }
            let Ok(rect) = window.inner_rect() else {
                continue;
            };
            if rect.right - rect.left < 400 || rect.bottom - rect.top < 300 {
                continue;
            }
            candidates.push(window);
        }

        let mut shown = 0;
        for window in candidates {
            // ShowWindowAsync never waits on the target app's UI thread; a busy
            // app must not stall the dock's IPC handler while being revealed.
            if let Err(error) = window.set_state_async(WindowState::Shown) {
                log::warn!(
                    "Failed to show a hidden window of {}: {error}",
                    exe.display()
                );
                continue;
            }
            // Best-effort foreground request after the async show; Windows may
            // deny focus when another app owns it, which must not fail reveal.
            let _ = window.focus();
            shown += 1;
        }

        Ok(shown)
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
