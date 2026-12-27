use super::recovery::Recovery;
use crate::{platform, state_backup};
use std::{path::PathBuf, sync::Mutex};

use slu_ipc::taskbar_guard::DETACH_MESSAGE;
use slu_utils::windows::{AppBarData, AppBarDataState, WindowEnumerator};
use windows::{
    Win32::{
        Foundation::{HWND, LPARAM, WPARAM},
        UI::WindowsAndMessaging::{
            RegisterWindowMessageW, SMTO_ABORTIFHUNG, SMTO_NORMAL, SW_HIDE, SW_SHOWNORMAL,
            SendMessageTimeoutW,
        },
    },
    core::HSTRING,
};

use crate::{error::Result, modules::taskbar::domain::TaskbarSystem, windows_api::WindowsApi};

const PRIMARY_TASKBAR_CLASS: &str = "Shell_TrayWnd";
const SECONDARY_TASKBAR_CLASS: &str = "Shell_SecondaryTrayWnd";
const GUARD_DETACH_TIMEOUT_MS: u32 = 1500;

pub struct WindowsTaskbar {
    // This is one shared Explorer setting, not one setting per monitor.
    original_state: Mutex<Option<Recovery>>,
}

fn recovery_folder() -> Result<PathBuf> {
    Ok(platform::local_data_dir()?.join("native-taskbar"))
}

fn recovery_path() -> Result<PathBuf> {
    Ok(recovery_folder()?.join(format!("{}.json", platform::logon_key()?)))
}

fn load_recovery(path: &std::path::Path) -> Result<Option<Recovery>> {
    let saved: Option<Recovery> = state_backup::load(path)?;
    if saved.is_some_and(|record| !record.valid()) {
        return Err("Invalid native taskbar backup; original file preserved".into());
    }
    Ok(saved)
}

fn state_from_flags(flags: u32) -> AppBarDataState {
    match flags {
        0 => AppBarDataState::BothOff,
        1 => AppBarDataState::AutoHide,
        2 => AppBarDataState::AlwaysOnTop,
        _ => AppBarDataState::BothOn,
    }
}

impl TaskbarSystem for WindowsTaskbar {
    fn create() -> Self {
        Self {
            original_state: Mutex::new(None),
        }
    }

    fn hide<F>(&self, may_move_focus: bool, still_hidden: F) -> Result<bool>
    where
        F: Fn() -> bool,
    {
        // Enumerated on every check: taskbars can be created (explorer restart, new monitor)
        // or destroyed while a pass is running.
        let handles = get_taskbars_handles()?;
        if handles.is_empty() {
            return Ok(false);
        }

        // ABM_SETSTATE makes explorer re-run its auto-hide logic and show the taskbar again,
        // which fires a new show event and so a new hide request. On Windows 10 21H2 that code
        // path can also crash explorer, so only send it when the state really has to change.
        // The auto-hide state is shared by all the taskbars, it belongs to the primary one.
        let primary = handles
            .iter()
            .find(|hwnd| WindowsApi::get_class(**hwnd) == PRIMARY_TASKBAR_CLASS)
            .unwrap_or(&handles[0]);
        let app_bar = AppBarData::from_handle(*primary);
        if !still_hidden() {
            return Ok(false);
        }
        let current = app_bar.state();
        {
            let mut original = self
                .original_state
                .lock()
                .unwrap_or_else(|p| p.into_inner());
            let path = recovery_path()?;
            let mut record = match *original {
                Some(record) => record,
                None => load_recovery(&path)?.unwrap_or(Recovery {
                    original: current as u32,
                    applied: current as u32,
                }),
            };
            let desired = if matches!(current, AppBarDataState::AutoHide | AppBarDataState::BothOn)
            {
                current
            } else {
                AppBarDataState::AutoHide
            };
            if original.is_none() || record.applied != desired as u32 {
                record.applied = desired as u32;
                state_backup::save(&path, &record)?;
                *original = Some(record);
            }
            if current != desired {
                app_bar.set_state(desired);
            }
        }

        // Explorer keeps a focused taskbar shown, so move the focus to the desktop first.
        // Only once per pass, as it can fall back to simulating an alt tap.
        let mut focus_moved = false;
        let foreground = WindowsApi::get_foreground_window();
        if may_move_focus && handles.contains(&foreground) {
            focus_moved = true;
            let desktop = WindowsApi::get_shell_window();
            if !desktop.is_invalid() {
                log::debug!("Native taskbar is focused, moving the focus to the desktop");
                if let Err(err) = WindowsApi::set_foreground(desktop.0 as isize) {
                    log::warn!("Failed to move the focus out of the native taskbar: {err:?}");
                }
            }
        }

        // moving the focus can take a while, don't hide a taskbar restored meanwhile
        if !still_hidden() {
            return Ok(focus_moved);
        }
        for hwnd in &handles {
            if WindowsApi::is_window_visible(*hwnd) {
                log::debug!("Hiding visible native taskbar {:?}", hwnd.0);
                let _ = WindowsApi::show_window_async(hwnd.0 as isize, SW_HIDE.0);
            }
        }
        Ok(focus_moved)
    }

    fn has_recovery(&self) -> Result<bool> {
        if self
            .original_state
            .lock()
            .unwrap_or_else(|p| p.into_inner())
            .is_some()
        {
            return Ok(true);
        }
        if !recovery_folder()?.try_exists()? {
            return Ok(false);
        }
        Ok(recovery_path()?.try_exists()?)
    }

    fn restore(&self) -> Result<()> {
        let handles = get_taskbars_handles()?;
        let Some(primary) = handles
            .iter()
            .find(|hwnd| WindowsApi::get_class(**hwnd) == PRIMARY_TASKBAR_CLASS)
            .or_else(|| handles.first())
        else {
            return Err("Native taskbar unavailable; restoration must be retried".into());
        };
        let mut all_detached = true;
        for hwnd in &handles {
            // Release every guard before showing any taskbar.
            all_detached &= detach_taskbar_guard(*hwnd);
        }
        let mut original = self
            .original_state
            .lock()
            .unwrap_or_else(|p| p.into_inner());
        let path = recovery_path();
        let record = match &path {
            Ok(path) => match *original {
                Some(saved) => Ok(Some(saved)),
                None => load_recovery(path),
            },
            Err(error) => Err(error.to_string().into()),
        };
        let mut first_error = None;
        match record {
            Ok(Some(saved)) => {
                let app_bar = AppBarData::from_handle(*primary);
                if let Some(flags) = saved.restore_to(app_bar.state() as u32) {
                    let state = state_from_flags(flags);
                    app_bar.set_state(state);
                    if app_bar.state() != state {
                        first_error =
                            Some("Native taskbar settings did not restore; backup retained".into());
                    }
                }
            }
            Ok(None) => {}
            Err(error) => {
                first_error = Some(error);
            }
        }
        for hwnd in handles {
            // A failure on one monitor must not prevent restoration on others.
            if let Err(error) = WindowsApi::show_window_async(hwnd.0 as isize, SW_SHOWNORMAL.0) {
                first_error.get_or_insert(error);
            }
        }
        if let Some(error) = first_error {
            return Err(error);
        }
        if !all_detached {
            return Err(
                "Native taskbar guard detach incomplete; restoration must be retried".into(),
            );
        }
        state_backup::remove(&path?)?;
        *original = None;
        Ok(())
    }
}

/// Asks the taskbar guard of `sluhk.dll` (if attached) to remove its subclass and uncloak the
/// taskbar. The message is handled by the subclass itself, so it works from any process and is a
/// no-op when no guard is attached.
fn detach_taskbar_guard(hwnd: HWND) -> bool {
    let message = unsafe { RegisterWindowMessageW(&HSTRING::from(DETACH_MESSAGE)) };
    if message == 0 {
        return false;
    }
    let delivered = unsafe {
        SendMessageTimeoutW(
            hwnd,
            message,
            WPARAM(0),
            LPARAM(0),
            SMTO_NORMAL | SMTO_ABORTIFHUNG,
            GUARD_DETACH_TIMEOUT_MS,
            None,
        )
    };
    if delivered.0 == 0 {
        log::warn!(
            "Native taskbar {:?} did not acknowledge the guard detach",
            hwnd.0
        );
    }
    delivered.0 != 0
}

fn get_taskbars_handles() -> Result<Vec<HWND>> {
    let mut founds = Vec::new();
    WindowEnumerator::new().for_each(|hwnd| {
        let class = WindowsApi::get_class(hwnd);
        if (class == PRIMARY_TASKBAR_CLASS || class == SECONDARY_TASKBAR_CLASS)
            && WindowsApi::get_title(hwnd).is_empty()
        {
            founds.push(hwnd);
        }
    })?;
    Ok(founds)
}
