//! Seelen UI user state: settings, per-widget items (toolbar, weg), performance mode and the
//! watcher of the user resources folder.

mod application;
pub(crate) use application::aevora_paths;
mod domain;
mod plugin_placement;

use std::{path::PathBuf, sync::Once};

use seelen_core::{
    handlers::SeelenEvent,
    state::{
        AppConfig, IconPackEntry, PerformanceMode, Settings, ToolbarState, Wallpaper, WegItems,
        by_monitor::MonitorConfiguration, by_wallpaper::WallpaperInstanceSettings,
    },
};
use tauri::{Emitter, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

use crate::{
    app::{emit_to_webviews, get_app_handle},
    error::{Result, ResultLogExt},
    utils::{constants::SEELEN_COMMON, date_based_hex_id},
    widgets::permissions::{WidgetPerm, request_widget_permission},
};

use self::application::BUNDLED_SETTINGS_BY_APP;

pub use self::{
    application::{
        AppSettings, FULL_STATE, PERFORMANCE_MODE, StateManager, TOOLBAR_ITEMS_MANAGER,
        WEG_ITEMS_MANAGER, initialize_user_resources_watcher,
    },
    domain::StateEvent,
};

/// Bridges the state events to the webviews. Registered on the first command access, as the
/// webviews always fetch the state before listening to its changes.
fn register_webviews_bridge() {
    static REGISTER: Once = Once::new();
    REGISTER.call_once(|| {
        StateManager::subscribe(|event| match event {
            StateEvent::SettingsChanged { settings } => {
                emit_to_webviews(SeelenEvent::StateSettingsChanged, &*settings);
            }
            StateEvent::PerformanceModeChanged { mode } => {
                emit_to_webviews(SeelenEvent::StatePerformanceModeChanged, mode);
            }
        });
    });
}

impl crate::tauri_handlers::Handlers {
    pub fn state_get_toolbar_items() -> ToolbarState {
        TOOLBAR_ITEMS_MANAGER.get()
    }

    pub fn state_write_toolbar_items(webview: WebviewWindow, items: ToolbarState) -> Result<()> {
        request_widget_permission(&webview, WidgetPerm::ModifyConfiguration)?;
        TOOLBAR_ITEMS_MANAGER.write(items.clone())?;
        // Keep open toolbars in sync when another window (e.g. settings) edits entries.
        // This is an internal event consumed by the built-in toolbar webviews.
        if let Ok(payload) = serde_json::to_string(&items) {
            let _ = get_app_handle().emit_str("aevora://toolbar-items-changed", payload);
        }
        Ok(())
    }

    pub fn state_get_weg_items() -> WegItems {
        WEG_ITEMS_MANAGER.get()
    }

    pub fn state_add_weg_media(webview: WebviewWindow) -> Result<()> {
        request_widget_permission(&webview, WidgetPerm::ModifyConfiguration)?;
        let items = WEG_ITEMS_MANAGER.add_media()?;
        emit_to_webviews(SeelenEvent::WegItemsChanged, items);
        Ok(())
    }

    pub fn state_write_weg_items(webview: WebviewWindow, items: WegItems) -> Result<()> {
        request_widget_permission(&webview, WidgetPerm::ModifyConfiguration)?;
        WEG_ITEMS_MANAGER.write(items)?;
        // Dock edits (reorder/remove) and Settings must see the same persisted
        // snapshot without waiting for a restart.
        emit_to_webviews(SeelenEvent::WegItemsChanged, WEG_ITEMS_MANAGER.get());
        Ok(())
    }

    pub fn state_get_settings(path: Option<PathBuf>) -> Result<Settings> {
        register_webviews_bridge();
        if let Some(path) = path {
            Ok(Settings::load(path)?)
        } else {
            Ok(FULL_STATE.load().settings.clone())
        }
    }

    pub fn state_get_default_settings() -> Result<Settings> {
        let mut settings = Settings::default();
        settings.sanitize()?;
        Ok(settings)
    }

    pub fn state_get_default_monitor_settings() -> MonitorConfiguration {
        MonitorConfiguration::default()
    }

    pub fn state_get_default_wallpaper_settings() -> WallpaperInstanceSettings {
        WallpaperInstanceSettings::default()
    }

    pub fn state_write_settings(webview: WebviewWindow, mut settings: Settings) -> Result<()> {
        request_widget_permission(&webview, WidgetPerm::ModifyConfiguration)?;
        settings.sanitize()?;
        StateManager::update_settings(move |state| {
            state.settings = settings;
            Ok(true)
        })?;
        crate::backups::application::on_settings_saved();
        Ok(())
    }

    pub fn state_merge_settings(
        webview: WebviewWindow,
        expected: Settings,
        settings: Settings,
    ) -> Result<Settings> {
        request_widget_permission(&webview, WidgetPerm::ModifyConfiguration)?;
        let mut actual = None;
        let mut changed = false;
        StateManager::update_settings(|state| {
            if let Some(merged) = state.settings.merge_user_edit(&expected, &settings)? {
                state.settings = merged;
                changed = true;
            }
            actual = Some(state.settings.clone());
            Ok(changed)
        })?;
        if changed {
            crate::backups::application::on_settings_saved();
        }
        actual.ok_or_else(|| "Settings merge produced no snapshot".into())
    }

    pub fn state_get_settings_by_app() -> Vec<AppConfig> {
        BUNDLED_SETTINGS_BY_APP.iter().cloned().collect()
    }

    pub fn state_request_wallpaper_addition() -> Result<()> {
        get_app_handle()
            .dialog()
            .file()
            .set_title("Pick Wallpapers")
            .add_filter("video", &Wallpaper::SUPPORTED_VIDEOS)
            .add_filter("image", &Wallpaper::SUPPORTED_IMAGES)
            .pick_files(|picked| {
                for path in picked.unwrap_or_default() {
                    if let Ok(path) = path.simplified().into_path() {
                        let folder_to_store = SEELEN_COMMON
                            .user_wallpapers_path()
                            .join(date_based_hex_id());
                        crate::get_tokio_handle().spawn(async move {
                            Wallpaper::create_from_file(&path, &folder_to_store, true)
                                .await
                                .log_error();
                        });
                    }
                }
            });
        Ok(())
    }

    pub fn state_add_icon_to_custom_icon_pack(_icon: IconPackEntry) -> Result<()> {
        // Keep the legacy SDK command callable, but do not panic the host for
        // an operation which has no implementation in this version.
        Err("Adding an icon through this legacy command is not supported".into())
    }

    pub fn state_get_performance_mode() -> PerformanceMode {
        register_webviews_bridge();
        PERFORMANCE_MODE.load()
    }
}
