pub use slu_ipc::commands::WegCli;
use slu_ipc::commands::WegCommand;
use std::collections::HashSet;

use seelen_core::{
    state::{WegItem, WegItemData},
    system_state::{SystrayIconAction, UserAppWindow},
};

use crate::{
    error::Result,
    platform::{shell, window::Window},
    state::WEG_ITEMS_MANAGER,
    system_modules::{
        apps::UserAppsManager, start::StartMenuManager, system_tray::SystemTrayManager,
    },
};

/// Mirrors `getWindowsForItem` from the frontend (see `weg/appManagement/appIdentity.ts`).
///
/// Grouping rules:
///   1. Item and window both have an app id: same application only when the ids are equal.
///   2. Otherwise the executable decides: the window process path equals the item relaunch
///      command, the item path, or the executable the window asks to be relaunched with.
fn normalized_path(path: &str) -> String {
    path.trim().to_lowercase().replace('\\', "/")
}

pub(super) fn item_executables(item: &WegItemData) -> HashSet<String> {
    let mut paths = HashSet::new();
    let item_path = normalized_path(&item.path.to_string_lossy());
    if item_path.ends_with(".exe") {
        paths.insert(item_path.clone());
    }
    if let Some(relaunch) = &item.relaunch {
        paths.insert(normalized_path(&relaunch.command));
    }
    for entry in StartMenuManager::instance().get_all() {
        if ((item
            .umid
            .as_ref()
            .zip(entry.umid.as_ref())
            .is_some_and(|(a, b)| a.eq_ignore_ascii_case(b)))
            || normalized_path(&entry.path.to_string_lossy()) == item_path)
            && let Some(target) = &entry.target
        {
            paths.insert(normalized_path(&target.to_string_lossy()));
        }
    }
    paths
}

pub(super) fn get_windows_for_item<'a>(
    item: &WegItemData,
    executables: &HashSet<String>,
    interactables: &'a [UserAppWindow],
) -> Vec<&'a UserAppWindow> {
    interactables
        .iter()
        .filter(|w| {
            if item.umid.is_some() && w.umid.is_some() {
                return item
                    .umid
                    .as_ref()
                    .zip(w.umid.as_ref())
                    .is_some_and(|(a, b)| a.eq_ignore_ascii_case(b));
            }
            if item.umid.is_none() && w.umid.is_some() && w.relaunch.is_some() {
                return false;
            }

            let win_path = w
                .process
                .path
                .as_ref()
                .map(|p| normalized_path(&p.to_string_lossy()))
                .or_else(|| w.relaunch.as_ref().map(|r| normalized_path(&r.command)))
                .unwrap_or_default();

            if win_path.is_empty() {
                return false;
            }

            executables.contains(&win_path)
                || (item
                    .umid
                    .as_ref()
                    .is_some_and(|id| id.eq_ignore_ascii_case("netease.uuyc"))
                    && win_path.ends_with("/gameviewer.exe"))
        })
        .collect()
}

pub fn process(cmd: WegCli) -> Result<()> {
    #[allow(irrefutable_let_patterns)]
    if let WegCommand::ForegroundOrRunApp { index } = cmd.subcommand {
        let weg_items = WEG_ITEMS_MANAGER.get();

        let all_items: Vec<&WegItem> = weg_items
            .left
            .iter()
            .chain(weg_items.center.iter())
            .chain(weg_items.right.iter())
            .filter(|item| matches!(item, WegItem::AppOrFile(_)))
            .collect();

        if all_items.len() <= index {
            return Ok(());
        }

        let WegItem::AppOrFile(inner_data) = all_items[index] else {
            return Ok(());
        };

        let interactables = UserAppsManager::instance().interactable_windows.to_vec();
        let executables = item_executables(inner_data);
        let windows = get_windows_for_item(inner_data, &executables, &interactables);

        // A locked/switched-away session rejects foreground changes: failing there only
        // produces misleading errors (and "app is stuck" symptoms on resume).
        if !crate::platform::session::is_interactive() {
            log::trace!("Ignoring dock activation while the session is not interactive");
            return Ok(());
        }

        if windows.is_empty() {
            let tray = SystemTrayManager::instance();
            let matching: Vec<_> = tray
                .icons()
                .into_iter()
                .filter(|icon| {
                    let path = normalized_path(&icon.executable_path.to_string_lossy());
                    // Browser tray icons can open an assistant or another profile.
                    path != "c:/windows/explorer.exe"
                        && !matches!(path.rsplit('/').next(), Some("chrome.exe" | "msedge.exe"))
                        && executables.contains(&path)
                })
                .collect();
            if matching.len() == 1 {
                return tray.send_action(&matching[0].session_id, &SystrayIconAction::LeftClick);
            }
            if !matching.is_empty() {
                return Ok(());
            }
            let command = inner_data
                .relaunch
                .as_ref()
                .map(|r| r.command.clone())
                .unwrap_or_else(|| inner_data.path.to_string_lossy().to_string());
            let args = inner_data
                .relaunch
                .as_ref()
                .and_then(|r| r.args.as_ref())
                .map(|a| a.to_string());
            let working_dir = inner_data
                .relaunch
                .as_ref()
                .and_then(|r| r.working_dir.clone());
            shell::execute(&command, args.as_deref(), working_dir.as_deref(), false)?;
        } else {
            // Launch or Activate: bring the most recently used window to the front. An
            // application that is already in the foreground is left as it is.
            let recent = windows.iter().max_by_key(|w| w.last_foreground_at);
            if let Some(w) = recent {
                let window = Window::from(w.id.handle);
                if window.is_window() {
                    window.unminimize()?;
                    window.focus()?;
                }
            }
        }
    }
    Ok(())
}
