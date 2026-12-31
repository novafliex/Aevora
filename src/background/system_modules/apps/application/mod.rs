#[cfg(windows)]
mod windows;

use std::{
    collections::HashMap,
    sync::{LazyLock, Mutex},
    time::{SystemTime, UNIX_EPOCH},
};

use seelen_core::system_state::{
    FocusedApp, UserAppWindow, WindowAttention, WindowHandle, WindowIdentity,
};

use crate::{
    error::{Result, ResultLogExt},
    event_manager,
    platform::window::Window,
    utils::lock_free::SyncVec,
};

use super::domain::{AppsSysEvent, AppsSystem, UserAppWinEvent, WindowChange};

#[cfg(windows)]
type Platform = windows::WindowsApps;

/// Windows the user has seen as application windows during this session. Applications that
/// hide their main window (system tray apps) keep it alive, so it can be told apart from the
/// internal helper windows they also keep around when it has to be shown again.
pub static SEEN_APP_WINDOWS: LazyLock<Mutex<HashMap<WindowHandle, WindowIdentity>>> =
    LazyLock::new(|| Mutex::new(HashMap::new()));

pub struct UserAppsManager {
    platform: Platform,
    /// The windows the user can interact with.
    pub interactable_windows: SyncVec<UserAppWindow>,
}

event_manager!(UserAppsManager, UserAppWinEvent);

impl UserAppsManager {
    pub fn instance() -> &'static Self {
        static MANAGER: LazyLock<UserAppsManager> = LazyLock::new(|| {
            let mut m = UserAppsManager::create();
            m.init().log_error();
            m
        });
        &MANAGER
    }

    fn create() -> Self {
        Self {
            platform: Platform::create(),
            interactable_windows: SyncVec::new(),
        }
    }

    fn init(&mut self) -> Result<()> {
        let mut windows = self.platform.list_windows();
        // The windows come in z-order (top-most first). Stamp last_foreground_at so that
        // clients sorting by that field preserve z-order on first load. Each item gets
        // now - index, keeping relative ordering without blocking any future foreground update.
        let now = now_millis();
        for (i, w) in windows.iter_mut().enumerate() {
            w.last_foreground_at = now - i as i64;
        }
        self.interactable_windows.replace(windows);
        self.platform.init(Self::on_platform_event)
    }

    fn on_platform_event(event: AppsSysEvent) {
        let manager = Self::instance();
        match event {
            AppsSysEvent::Added { window } => manager.add_window(*window),
            AppsSysEvent::Removed { hwnd } => manager.remove_window(hwnd),
            AppsSysEvent::Changed { hwnd, change } => manager.apply_change(hwnd, change),
            AppsSysEvent::BadgesChanged => manager.refresh_badge_values(),
        }
    }

    pub fn contains_win(&self, window: &Window) -> bool {
        let hwnd = window.handle();
        self.interactable_windows.any(|w| w.id.handle == hwnd)
    }

    /// Single locked check-and-insert, so a window reported twice is not duplicated.
    fn add_window(&self, mut window: UserAppWindow) {
        let hwnd = window.id.handle;
        if self.platform.is_focused(hwnd) {
            window.last_foreground_at = now_millis();
        }
        let inserted = self
            .interactable_windows
            .get_or_insert_with(|w| w.id.handle == hwnd, || window);
        if inserted {
            Self::send(UserAppWinEvent::Added(hwnd));
        }
    }

    fn remove_window(&self, hwnd: WindowHandle) {
        let mut removed = None;
        self.interactable_windows.retain(|w| {
            let keep = w.id.handle != hwnd;
            if !keep {
                removed = Some(w.id);
            }
            keep
        });
        if let Some(id) = removed {
            let native = Window::from(hwnd);
            // Prune dead/reused handles on every removal (cheap GetWindowThreadProcessId
            // per cached identity), and remember windows that the app only hid to tray.
            // A destroyed window has no hidden HWND to reveal and its identity is now
            // handle-only, so it must never be inserted as a reveal candidate.
            let hidden =
                id.pid != 0 && native.is_window() && !native.is_visible() && native.id() == id;
            if let Ok(mut seen) = SEEN_APP_WINDOWS.lock() {
                retain_live_seen(&mut seen, |handle| {
                    let candidate = Window::from(handle);
                    candidate.is_window().then(|| candidate.process_id())
                });
                if hidden {
                    // A new process may have reused both the HWND and the PID.
                    seen.insert(hwnd, id);
                }
            }
            Self::send(UserAppWinEvent::Removed(hwnd));
        }
    }

    fn apply_change(&self, hwnd: WindowHandle, change: WindowChange) {
        let mut changed = false;
        // The foreground change clears the attention while holding this same lock, so the
        // attention checks below can not race with the window being activated.
        self.interactable_windows.for_each(|data| {
            if data.id.handle == hwnd {
                changed = self.update_window_data(data, change.clone());
            }
        });
        if changed {
            Self::send(UserAppWinEvent::Updated(hwnd));
        }
    }

    /// Returns whether the window data changed.
    fn update_window_data(&self, data: &mut UserAppWindow, change: WindowChange) -> bool {
        match change {
            WindowChange::Title {
                title,
                app_name,
                umid,
                relaunch,
                prevent_pinning,
            } => {
                data.badge_value = umid
                    .as_deref()
                    .and_then(|umid| self.platform.badge_value(umid));
                data.title = title;
                data.app_name = app_name;
                data.umid = umid;
                data.relaunch = relaunch;
                data.prevent_pinning = prevent_pinning;
            }
            WindowChange::Placement {
                is_zoomed,
                is_fullscreen,
                rect,
                monitor,
            } => {
                data.is_zoomed = is_zoomed;
                data.is_fullscreen = is_fullscreen;
                data.rect = rect;
                data.monitor = monitor;
            }
            WindowChange::Foreground => {
                data.last_foreground_at = now_millis();
                data.attention = WindowAttention::None;
            }
            WindowChange::Minimized { minimized } => {
                data.is_iconic = minimized;
            }
            WindowChange::Attention { attention } => {
                if data.attention == attention {
                    return false;
                }
                let allowed = match attention {
                    // the active window is already in front of the user
                    WindowAttention::Flashing => !self.platform.is_focused(data.id.handle),
                    // only a flash still in progress can end highlighted, not an activated window
                    WindowAttention::Highlighted => data.attention == WindowAttention::Flashing,
                    WindowAttention::None => true,
                };
                if !allowed {
                    return false;
                }
                data.attention = attention;
            }
            WindowChange::BadgeIcon {
                icon_path,
                updated_at,
            } => {
                data.badge_icon_path = icon_path;
                data.badge_updated_at = updated_at;
            }
        }
        true
    }

    fn refresh_badge_values(&self) {
        let mut updated = Vec::new();
        self.interactable_windows.for_each(|w| {
            let value = w
                .umid
                .as_deref()
                .and_then(|umid| self.platform.badge_value(umid));
            if w.badge_value != value {
                w.badge_value = value;
                updated.push(w.id.handle);
            }
        });
        for hwnd in updated {
            Self::send(UserAppWinEvent::Updated(hwnd));
        }
    }

    pub fn focused_app(&self) -> FocusedApp {
        self.platform.focused_app()
    }

    pub fn mouse_position(&self) -> [i32; 2] {
        self.platform.mouse_position()
    }

    pub fn is_key_down(&self, key: &str) -> Result<bool> {
        self.platform.is_key_down(key)
    }

    pub fn toggle_desktop(&self) -> Result<()> {
        self.platform.toggle_desktop()
    }
}

/// Drops identities whose handle no longer belongs to the same process. Unlike
/// `Window::id()`, this only reads `GetWindowThreadProcessId` and never opens a
/// process handle, so pruning on every window removal stays cheap.
pub(crate) fn retain_live_seen<F>(seen: &mut HashMap<WindowHandle, WindowIdentity>, live_pid: F)
where
    F: Fn(WindowHandle) -> Option<u32>,
{
    seen.retain(|&handle, identity| {
        live_pid(handle).is_some_and(|pid| pid != 0 && pid == identity.pid)
    });
}

fn now_millis() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn identity(handle: WindowHandle, pid: u32) -> WindowIdentity {
        WindowIdentity {
            handle,
            pid,
            process_created_at: 12345,
        }
    }

    #[test]
    fn stale_seen_identities_are_pruned_when_handles_are_destroyed_or_reused() {
        let mut seen = HashMap::from([
            (1, identity(1, 10)), // still owned by the same process
            (2, identity(2, 20)), // destroyed
            (3, identity(3, 30)), // handle reused by a different process
            (4, identity(4, 40)), // hidden window of a tray app, still alive
        ]);
        let live = [(1, 10), (3, 99), (4, 40)];
        retain_live_seen(&mut seen, |handle| {
            live.iter().find(|(h, _)| *h == handle).map(|(_, pid)| *pid)
        });
        assert_eq!(seen.len(), 2);
        assert_eq!(seen.get(&1), Some(&identity(1, 10)));
        assert_eq!(seen.get(&4), Some(&identity(4, 40)));
    }

    #[test]
    fn repeated_hwnd_and_pid_reuse_keeps_only_the_latest_process_identity() {
        let mut seen = HashMap::new();
        for process_created_at in 1..=1000 {
            let id = WindowIdentity {
                process_created_at,
                ..identity(7, 77)
            };
            seen.insert(id.handle, id);
            retain_live_seen(&mut seen, |_| Some(77));
            assert_eq!(seen.len(), 1);
            assert_eq!(seen.get(&7), Some(&id));
        }
        retain_live_seen(&mut seen, |_| Some(0));
        assert!(seen.is_empty());
    }

    #[test]
    fn a_destroyed_window_identity_is_never_treated_as_live() {
        let mut seen = HashMap::from([(7, identity(7, 77))]);
        retain_live_seen(&mut seen, |_| None);
        assert!(seen.is_empty());
    }
}
