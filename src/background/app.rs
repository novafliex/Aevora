use slu_ipc::messages::SvcAction;
use tauri::{AppHandle, Emitter, Wry};

use seelen_core::{handlers::SeelenEvent, state::shortcuts::resolve_shortcuts};

use crate::{
    APP_HANDLE,
    cli::ServicePipe,
    error::{Result, ResultLogExt},
    migrations::Migrations,
    platform::{self, startup},
    resources::RESOURCES,
    session::reemit_session,
    state::{AppSettings, FULL_STATE, initialize_user_resources_watcher},
    system_modules::user::reemit_user,
    utils::discord::{start_discord_rpc, update_discord_rpc},
    widgets::{
        manager::WIDGET_MANAGER, popups::shortcut_conflicts::show_shortcut_conflict_popup,
        weg::SeelenWeg,
    },
};

/// Tauri app handle
pub fn get_app_handle<'a>() -> &'a AppHandle<Wry> {
    APP_HANDLE
        .get()
        .expect("get_app_handle called but app is still not initialized")
}

pub fn emit_to_webviews<S>(event: &str, payload: S)
where
    S: serde::Serialize,
{
    emit_to_webviews_with_json(event, || serde_json::to_string(&payload));
}

/// Defer JSON encoding until we know the session can receive the event.
pub(crate) fn emit_to_webviews_with_json(
    event: &str,
    encode: impl FnOnce() -> serde_json::Result<String>,
) {
    if !crate::platform::session::is_interactive() {
        return;
    }

    // Private events have no legacy Tauri receivers. Avoid serializing
    // potentially large snapshots when the authenticated hub has no listeners.
    let public = SeelenEvent::external_widget_allowed(event);
    if !public && !crate::server::events::EVENTS_HUB.has_listeners(event) {
        return;
    }

    // serialized once and shared by both transports
    let payload = match encode() {
        Ok(payload) => payload,
        Err(err) => {
            log::error!("Failed to serialize event {event}: {err}");
            return;
        }
    };

    crate::server::events::EVENTS_HUB.publish(event, &payload);
    // Keep the legacy Tauri transport only for public events. A global Tauri
    // listener is not authenticated by the websocket policy, and even a
    // targeted Tauri emit may reach listeners registered with Any.
    // Built-in consumers of private events use the authenticated SDK subscribe().
    if public {
        get_app_handle().emit_str(event, payload).log_error();
    }
}

pub struct SeelenUI {}

/* ============== Methods ============== */
impl SeelenUI {
    /// this fn prepares the app loading assets and settings in memory parallelly
    pub async fn pre_start() -> Result<()> {
        crate::utils::asset_scope::restrict_private_assets()?;
        Migrations::run_all()?;

        let webview_check = tokio::task::spawn(async {
            crate::measure!(
                "Webview optimal state",
                crate::utils::integrity::check_for_webview_optimal_state().await
            )
        });

        crate::measure!("RESOURCES", RESOURCES.initialize().await);
        // Start Menu items are loaded lazily on first lookup (Dock header/apps menu),
        // so startup does not block on scanning every shortcut and MSIX package.
        crate::measure!("APP SETTINGS", FULL_STATE.load());

        if !webview_check.await.unwrap_or(false) {
            return Err("Webview optimal state check failed".into());
        }

        FULL_STATE.rcu(|state| {
            let mut state = state.cloned();
            state.complete_initialization(&RESOURCES);
            state
        });

        Ok(())
    }

    pub async fn start() -> Result<()> {
        let state = FULL_STATE.load();
        rust_i18n::set_locale(state.locale());

        crate::aevora_tray::start().log_error();

        if crate::aevora_tray::is_aevora_desktop_active() {
            if state.is_weg_enabled() {
                SeelenWeg::queue_native_taskbar_hide();
            }
        } else {
            // Tray-resident by default: keep the native Windows desktop untouched
            // until the user switches to the Aevora desktop from the tray icon.
            WIDGET_MANAGER.suspend_all();
            SeelenWeg::restore_native_taskbar().log_error();
        }

        WIDGET_MANAGER.reconcile()?;
        SeelenWeg::listen_for_taskbar_changes();
        platform::start()?;
        crate::native_ui::start().log_error();
        crate::widgets::webview::start_z_order_guard();
        crate::widgets::webview::listen_for_shell_restart();

        start_discord_rpc()?;

        initialize_user_resources_watcher()?;

        let widgets = RESOURCES.widgets();
        let widget_refs: Vec<_> = widgets.iter().map(|w| w.as_ref()).collect();
        let (resolved, _) = resolve_shortcuts(&state.settings, &widget_refs);

        if !crate::cli::shortcuts::SHORTCUTS_PAUSED.load(std::sync::atomic::Ordering::Acquire) {
            ServicePipe::request(SvcAction::SetShortcuts(resolved))?;
        }

        Ok(())
    }

    pub fn on_settings_change(state: &AppSettings) -> Result<()> {
        update_discord_rpc(state.settings.drpc).log_error();
        rust_i18n::set_locale(state.locale());

        let widgets = RESOURCES.widgets();
        let widget_refs: Vec<_> = widgets.iter().map(|w| w.as_ref()).collect();
        let (resolved, has_conflicts) = resolve_shortcuts(&state.settings, &widget_refs);
        if has_conflicts {
            show_shortcut_conflict_popup().log_error();
        }
        if !crate::cli::shortcuts::SHORTCUTS_PAUSED.load(std::sync::atomic::Ordering::Acquire) {
            ServicePipe::request(SvcAction::SetShortcuts(resolved))?;
        }

        // Keep the native taskbar hidden only while the Aevora desktop is the active one;
        // in tray-resident (Windows desktop) mode, settings changes must not take over.
        let restore_result = if state.is_weg_enabled()
            && crate::aevora_tray::is_aevora_desktop_active()
        {
            SeelenWeg::queue_native_taskbar_hide();
            Ok(())
        } else if crate::aevora_tray::is_aevora_desktop_active() {
            SeelenWeg::restore_native_taskbar()
        } else {
            Ok(())
        };

        // Re-emit user and session so streaming mode redaction takes effect immediately.
        reemit_user();
        reemit_session();
        restore_result
    }

    pub fn is_auto_start_enabled() -> Result<bool> {
        startup::is_enabled()
    }

    pub fn set_auto_start(enabled: bool) -> Result<()> {
        ServicePipe::request(SvcAction::SetStartup(enabled))
    }
}
