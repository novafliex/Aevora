//! Only the first creation of settings or an explicit Settings action may seed a desktop.
use crate::{
    error::Result,
    utils::{atomic_write_file, constants::SEELEN_COMMON},
};
use seelen_core::{
    resource::WidgetId,
    state::{Settings, by_widget::GenericWidgetSettings},
};
use serde_json::{Value, json};
use std::{
    collections::HashMap,
    path::Path,
    sync::atomic::{AtomicBool, Ordering},
};
use tauri::Manager;
use uuid::Uuid;

pub const WORKSPACE: &str = "@local/aevora-workspace";
static FRESH: AtomicBool = AtomicBool::new(false);

pub fn is_new_install() -> bool {
    FRESH.load(Ordering::Acquire)
}

fn eligible(dir: &Path) -> bool {
    ![
        "settings.json",
        "settings.json.last-good",
        "settings_shortcuts.json",
        "settings_by_app.yml",
        "aevora-layouts.json",
        "aevora-desktop-edit.json",
        "aevora-appearance.json",
        "desktop-v1.done",
    ]
    .iter()
    .any(|name| dir.join(name).exists())
}

/// Pure decision table for first-run initialization. Existing profiles and
/// intentionally emptied desktops are sealed so they can never be mistaken for
/// a brand-new installation later.
#[derive(Debug, PartialEq, Eq)]
enum InitDecision {
    AlreadyDone,
    SealExisting,
    ResumePending,
    StartFresh,
}

fn classify(dir: &Path, has_store_state: bool) -> InitDecision {
    if dir.join("desktop-v1.done").is_file() {
        InitDecision::AlreadyDone
    } else if dir.join("desktop-v1.pending").is_file() {
        InitDecision::ResumePending
    } else if !eligible(dir) || has_store_state {
        InitDecision::SealExisting
    } else {
        InitDecision::StartFresh
    }
}

// A pending journal survives a crash before either settings or activation.
// Never infer intent from the number of widgets, instances or pins.
pub fn prepare() -> Result<()> {
    let dir = SEELEN_COMMON.app_data_dir();
    let has_store_state = [WidgetId::known_weg(), WidgetId::known_toolbar()]
        .iter()
        .any(|id| SEELEN_COMMON.widget_data_dir(id).join("state.yml").exists());

    let decision = classify(dir, has_store_state);
    match decision {
        InitDecision::AlreadyDone => {
            // A completed initialization must never leave a stale journal behind.
            let pending = dir.join("desktop-v1.pending");
            if pending.is_file() {
                let _ = std::fs::remove_file(pending);
            }
            return Ok(());
        }
        InitDecision::SealExisting => {
            // Existing users are never migrated onto the default template, and
            // clearing widgets or Dock entries later must not make them "fresh".
            atomic_write_file(&dir.join("desktop-v1.done"), b"1")?;
            atomic_write_file(&dir.join("desktop-v1.mode"), b"0")?;
            return Ok(());
        }
        InitDecision::ResumePending | InitDecision::StartFresh => {}
    }

    let pending = dir.join("desktop-v1.pending");
    if decision == InitDecision::StartFresh {
        atomic_write_file(&pending, b"1")?;
    }
    if !SEELEN_COMMON.settings_path().exists() {
        let mut settings = Settings::default();
        settings.by_widget.wall.enabled = false;
        apply(&mut settings);
        settings.sanitize()?;
        let mut main = serde_json::to_value(&settings)?;
        if let Some(obj) = main.as_object_mut() {
            obj.remove("shortcuts");
            obj.remove("byApp");
        }
        atomic_write_file(
            SEELEN_COMMON.settings_path(),
            &serde_json::to_vec_pretty(&main)?,
        )?;
    }
    // A previously committed configuration always wins, including intentional emptiness.
    Settings::load(SEELEN_COMMON.settings_path())?;
    FRESH.store(true, Ordering::Release);
    Ok(())
}

pub fn remember(active: bool) {
    let dir = SEELEN_COMMON.app_data_dir();
    if dir.join("desktop-v1.done").is_file() {
        if let Err(err) = atomic_write_file(
            &dir.join("desktop-v1.mode"),
            if active { b"1" } else { b"0" },
        ) {
            log::warn!("Could not save desktop selection: {err}");
        }
    }
}

pub fn enter() -> Result<()> {
    let dir = SEELEN_COMMON.app_data_dir();
    if is_new_install() {
        crate::aevora_tray::set_aevora_desktop(true)?;
        atomic_write_file(&dir.join("desktop-v1.mode"), b"1")?;
        std::fs::rename(dir.join("desktop-v1.pending"), dir.join("desktop-v1.done"))?;
    } else if dir.join("desktop-v1.done").is_file()
        && std::fs::read(dir.join("desktop-v1.mode")).is_ok_and(|mode| mode == b"1")
    {
        crate::aevora_tray::set_aevora_desktop(true)?;
    }
    Ok(())
}

fn entry(path: &Path, name: &str, kind: &str) -> Value {
    json!({"id":Uuid::new_v4(),"name":name,"type":kind,"target":path})
}

// Use the shell's original .lnk so Windows keeps arguments, working directory and app identity.
fn groups() -> [Vec<Value>; 2] {
    let mut common = Vec::new();
    let mut work = Vec::new();
    let windows = SEELEN_COMMON.system_dir();
    let explorer = windows.join("explorer.exe");
    if explorer.is_file() {
        common.push(entry(&explorer, "文件资源管理器", "app"));
    }
    let menu = crate::system_modules::start::StartMenuManager::instance().get_all();
    let mut used = std::collections::HashSet::new();
    let categories: [(&[&str], bool); 4] = [
        (
            &[
                "msedge.exe",
                "chrome.exe",
                "firefox.exe",
                "brave.exe",
                "opera.exe",
            ],
            false,
        ),
        (
            &[
                "wechat.exe",
                "weixin.exe",
                "telegram.exe",
                "discord.exe",
                "qq.exe",
            ],
            false,
        ),
        (
            &[
                "notepad.exe",
                "calc.exe",
                "calculatorapp.exe",
                "snippingtool.exe",
            ],
            false,
        ),
        (
            &[
                "code.exe",
                "winword.exe",
                "wps.exe",
                "libreoffice.exe",
                "excel.exe",
            ],
            true,
        ),
    ];
    for (candidates, is_work) in categories {
        if let Some(item) = menu.iter().find(|item| {
            let Some(target) = &item.target else {
                return false;
            };
            let name = target
                .file_name()
                .unwrap_or_default()
                .to_string_lossy()
                .to_ascii_lowercase();
            candidates.contains(&name.as_str())
                && item.path.is_file()
                && target.is_file()
                && !item.display_name.to_lowercase().contains("uninstall")
                && !item.display_name.contains("卸载")
                && used.insert(name)
        }) {
            let mut app = entry(&item.path, &item.display_name, "app");
            if let Some(umid) = &item.umid {
                app["umid"] = json!(umid);
            }
            app["iconPath"] = json!(item.target);
            if is_work {
                work.push(app);
            } else if common.len() < 3 {
                common.push(app);
            }
        }
    }
    if common.len() < 3 {
        let editor = windows.join("System32").join("notepad.exe");
        if editor.is_file() && !used.contains("notepad.exe") {
            common.push(entry(&editor, "记事本", "app"));
        }
    }
    for (path, name) in [
        (crate::app::get_app_handle().path().document_dir(), "文档"),
        (crate::app::get_app_handle().path().download_dir(), "下载"),
    ] {
        if let Ok(folder) = path
            && folder.is_dir()
        {
            work.push(entry(&folder, name, "folder"));
        }
    }
    let shell = windows.join("System32").join("cmd.exe");
    if work.len() < 4 && shell.is_file() {
        work.push(entry(&shell, "命令提示符", "app"));
    }
    [common, work]
}

/// Editable desktop widgets seeded by the official template. Kept separate from
/// Dock/toolbar/plugin settings so applying the template in Settings never resets
/// unrelated user configuration.
pub fn desktop_widgets() -> HashMap<WidgetId, GenericWidgetSettings> {
    let mut instances = HashMap::new();
    for (slot, entries) in groups().into_iter().enumerate() {
        let config = json!({
            "title": if slot == 0 { "AI Workspace" } else { "Development" },
            "slot": slot,
            "signature": true,
            "showTitle": true,
            "layout": "grid",
            "material": "none",
            "columns": if slot == 0 { 3 } else { 4 },
            "gap": if slot == 0 { 16 } else { 12 },
            "iconSize": 36,
            "radius": 17,
            "opacity": 45,
            "symbol": if slot == 0 { "✧" } else { "{}" },
            "entries": entries
        });
        instances.insert(
            Uuid::new_v4(),
            serde_json::from_value(config).expect("workspace object"),
        );
    }
    let mut widgets = HashMap::new();
    widgets.insert(
        WidgetId::from(WORKSPACE),
        GenericWidgetSettings {
            enabled: true,
            instances: Some(instances),
            ..Default::default()
        },
    );
    widgets
}

/// Fresh-install profile defaults: template widgets plus the compact Dock and
/// minimal status bar. Wallpaper replacement is disabled so the user's current
/// Windows wallpaper remains the desktop background.
pub fn apply(settings: &mut Settings) {
    let by = &mut settings.by_widget;
    by.weg.enabled = true;
    by.weg.mode = seelen_core::state::SeelenWegSettings::default().mode;
    by.weg.size = 42;
    by.weg.position = seelen_core::state::SeelenWegSettings::default().position;
    by.fancy_toolbar.enabled = true;
    by.others.extend(desktop_widgets());
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn existing_or_cleared_profiles_are_never_fresh() {
        let dir = std::env::temp_dir().join(Uuid::new_v4().to_string());
        std::fs::create_dir_all(&dir).unwrap();
        assert!(eligible(&dir));
        for file in [
            "settings.json",
            "desktop-v1.done",
            "aevora-layouts.json",
            "settings_by_app.yml",
        ] {
            std::fs::write(dir.join(file), b"{}").unwrap();
            assert!(!eligible(&dir));
            std::fs::remove_file(dir.join(file)).unwrap();
        }
        std::fs::remove_dir(dir).unwrap();
    }

    #[test]
    fn initialization_decisions_never_treat_existing_or_emptied_profiles_as_fresh() {
        let dir = std::env::temp_dir().join(Uuid::new_v4().to_string());
        std::fs::create_dir_all(&dir).unwrap();
        assert_eq!(classify(&dir, false), InitDecision::StartFresh);
        // Dock/toolbar state without settings still means this profile belonged to a user.
        assert_eq!(classify(&dir, true), InitDecision::SealExisting);
        std::fs::write(dir.join("settings.json"), b"{}").unwrap();
        assert_eq!(classify(&dir, false), InitDecision::SealExisting);
        // An intentionally emptied settings file or removed workspace still exists on disk.
        std::fs::write(dir.join("settings.json"), b"{}").unwrap();
        assert_eq!(classify(&dir, false), InitDecision::SealExisting);
        std::fs::write(dir.join("desktop-v1.pending"), b"1").unwrap();
        assert_eq!(classify(&dir, false), InitDecision::ResumePending);
        std::fs::write(dir.join("desktop-v1.done"), b"1").unwrap();
        assert_eq!(classify(&dir, false), InitDecision::AlreadyDone);
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn existing_profile_state_is_sealed_and_not_reinitialized() {
        let dir = std::env::temp_dir().join(Uuid::new_v4().to_string());
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("settings.json"), b"{}").unwrap();
        assert_eq!(classify(&dir, false), InitDecision::SealExisting);
        // Removing the workspace/Dock configuration later must not make the profile fresh.
        assert!(dir.join("settings.json").exists());
        std::fs::write(dir.join("desktop-v1.done"), b"1").unwrap();
        assert_eq!(classify(&dir, false), InitDecision::AlreadyDone);
        std::fs::remove_dir_all(dir).unwrap();
    }
}
