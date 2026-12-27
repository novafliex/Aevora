use std::{
    path::Path,
    sync::{Arc, Mutex},
};

use seelen_core::state::{CssStyles, Dialog, DialogContent, Settings};

use crate::{
    app::SeelenUI,
    error::{Result, ResultLogExt},
    resources::ResourceManager,
    state::domain::StateEvent,
    utils::constants::SEELEN_COMMON,
    widgets::{
        manager::WIDGET_MANAGER, trigger_dialog_backend, window_manager::state_v2::WM_STATE,
    },
};

use super::{AppSettings, FULL_STATE, StateManager, settings_transaction::update_snapshot};

impl AppSettings {
    pub(super) fn emit_settings(&self) -> Result<()> {
        StateManager::send(StateEvent::SettingsChanged {
            settings: Box::new(self.settings.clone()),
        });
        let change_result = SeelenUI::on_settings_change(self);
        WIDGET_MANAGER.reconcile().log_error();
        WM_STATE.lock().on_settings_changed();
        change_result
    }

    pub(super) fn read_settings() -> Settings {
        let path = SEELEN_COMMON.settings_path();
        if path.exists() {
            match Settings::load(path) {
                Ok(settings) => return settings,
                Err(err) => {
                    log::error!("Failed to read settings: {err}");
                    show_corrupted_state_to_user(SEELEN_COMMON.settings_path());
                }
            }
        }
        Settings::default()
    }

    /// Resources id changed for remote/downloaded resources.
    pub(super) fn migration_v2_5_0(&mut self, resources: &ResourceManager) -> Result<()> {
        resources.themes.iter_sync(|new_id, theme| {
            let Some(remote) = &theme.metadata.internal.remote else {
                return true;
            };

            let Some(old_id) = remote.deprecated_id.clone() else {
                return true;
            };
            let old_id = old_id.into();

            if let Some(config) = self.settings.by_theme.remove(&old_id) {
                self.settings.by_theme.insert(new_id.clone(), config);
            };

            for id in &mut self.settings.active_themes {
                if id == &old_id {
                    *id = new_id.clone();
                }
            }
            true
        });

        resources.wallpapers.iter_sync(|new_id, wallpaper| {
            let Some(remote) = &wallpaper.metadata.internal.remote else {
                return true;
            };

            let Some(old_id) = remote.deprecated_id.clone() else {
                return true;
            };
            let old_id = old_id.into();

            if let Some(config) = self.settings.by_wallpaper.remove(&old_id) {
                self.settings.by_wallpaper.insert(new_id.clone(), config);
            };

            for collection in &mut self.settings.wallpaper_collections {
                for id in &mut collection.wallpapers {
                    if id == &old_id {
                        *id = new_id.clone();
                    }
                }
            }
            true
        });

        resources.widgets.iter_sync(|k, v| {
            let Some(remote) = &v.metadata.internal.remote else {
                return true;
            };

            let Some(old_id) = remote.deprecated_id.clone() else {
                return true;
            };
            let old_id = old_id.into();

            if let Some(config) = self.settings.by_widget.others.remove(&old_id) {
                self.settings.by_widget.others.insert(k.clone(), config);
            };

            self.settings.monitors_v3.values_mut().for_each(|monitor| {
                if let Some(config) = monitor.by_widget.remove(&old_id) {
                    monitor.by_widget.insert(k.clone(), config);
                };
            });
            true
        });

        Ok(())
    }

    /// Sanitize wallpaper collections to remove non-existent wallpaper IDs
    pub(super) fn sanitize_wallpaper_collections(&mut self, resources: &ResourceManager) -> bool {
        let mut changed = false;
        for collection in &mut self.settings.wallpaper_collections {
            let original_len = collection.wallpapers.len();
            collection
                .wallpapers
                .retain(|wallpaper_id| resources.wallpapers.contains_sync(wallpaper_id));
            if collection.wallpapers.len() != original_len {
                changed = true;
            }
        }
        changed
    }
}

static SETTINGS_UPDATE_GATE: Mutex<()> = Mutex::new(());

impl StateManager {
    /// Serialize all runtime writers and persist before publishing the new state.
    pub(crate) fn update_settings(
        change: impl FnOnce(&mut AppSettings) -> Result<bool>,
    ) -> Result<()> {
        Self::update_settings_inner(true, change)
    }

    /// Resource watcher sanitization historically updates the runtime snapshot
    /// only, without discarding user preferences from disk.
    pub(super) fn update_runtime_settings(
        change: impl FnOnce(&mut AppSettings) -> Result<bool>,
    ) -> Result<()> {
        Self::update_settings_inner(false, change)
    }

    fn update_settings_inner(
        persist: bool,
        change: impl FnOnce(&mut AppSettings) -> Result<bool>,
    ) -> Result<()> {
        update_snapshot(
            &SETTINGS_UPDATE_GATE,
            || FULL_STATE.load().cloned(),
            change,
            |candidate| {
                if persist {
                    candidate.settings.save(SEELEN_COMMON.settings_path())?;
                }
                Ok(())
            },
            |candidate| {
                let candidate = Arc::new(candidate);
                FULL_STATE.store(candidate.clone());
                candidate.emit_settings().map_err(|error| {
                    if persist {
                        format!("Settings saved; runtime update failed: {error}").into()
                    } else {
                        error
                    }
                })
            },
        )
    }
}

fn show_corrupted_state_to_user(path: &Path) {
    let path = path.to_path_buf();
    std::thread::spawn(move || {
        let dialog = Dialog {
            title: vec![DialogContent::Group {
                items: vec![
                    DialogContent::Icon {
                        name: "BiSolidError".to_string(),
                        styles: Some(
                            CssStyles::new()
                                .add("color", "var(--color-red-800)")
                                .add("height", "1.2rem"),
                        ),
                    },
                    DialogContent::Text {
                        value: t!("runtime.corrupted_data").to_string(),
                        styles: None,
                    },
                ],
                styles: Some(CssStyles::new().add("alignItems", "center")),
            }],
            content: vec![
                DialogContent::Text {
                    value: t!("runtime.corrupted_file").to_string(),
                    styles: None,
                },
                DialogContent::Text {
                    value: format!("{}: {:?}", t!("runtime.corrupted_file_path"), path),
                    styles: None,
                },
            ],
            ..Default::default()
        };

        trigger_dialog_backend(dialog).log_error();
    });
}
