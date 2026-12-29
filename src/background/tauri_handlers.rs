use std::path::PathBuf;
use seelen_core::{
    handlers::SelfEventsToken, rect::Rect, resource::*, state::by_monitor::MonitorConfiguration,
    state::by_wallpaper::WallpaperInstanceSettings, state::context_menu::*,
    state::settings::shortcuts::SystemShortcutDeclaration, state::*, system_state::*,
};

pub struct Handlers;

seelen_core::gen_tauri_wrappers!();

pub fn register_invoke_handler(
    app_builder: tauri::Builder<tauri::Wry>,
) -> tauri::Builder<tauri::Wry> {
    let dispatch: fn(tauri::ipc::Invoke<tauri::Wry>) -> bool =
        seelen_core::gen_tauri_invoke_handler!();
    app_builder.invoke_handler(move |invoke| {
        let command = invoke.message.command();
        if !public_widget_command(command) && !is_bundled(invoke.message.webview().label()) {
            invoke
                .resolver
                .reject("Command unavailable to external widgets");
            return true;
        }
        if settings_only(command) {
            let webview = invoke.message.webview();
            let settings =
                crate::widgets::webview::WidgetWebviewLabel::try_from_raw(webview.label())
                    .is_ok_and(|label| label.widget_id == WidgetId::known_settings());
            if !settings
                || !webview
                    .url()
                    .is_ok_and(|url| url.path() == "/react/settings/index.html")
            {
                invoke
                    .resolver
                    .reject("Only the built-in settings window may perform this action");
                return true;
            }
        }
        dispatch(invoke)
    })
}

pub(crate) fn is_bundled(raw: &str) -> bool {
    crate::widgets::webview::WidgetWebviewLabel::try_from_raw(raw).is_ok_and(|label| {
        crate::resources::RESOURCES
            .widgets
            .read_sync(&label.widget_id, |_, widget| {
                widget.metadata.internal.bundled
            })
            .unwrap_or(false)
    })
}

/// External widgets default to display, status, and their own data. The small set of
/// grantable actions still goes through the per-widget permission manager.
fn public_widget_command(command: &str) -> bool {
    matches!(
        command,
        "get_self_token"
            | "set_current_widget_status"
            | "get_self_window_handle"
            | "normalize_self_device_pixel_ratio"
            | "set_self_position"
            | "set_self_z_order"
            | "request_focus"
            | "log_from_webview"
            | "is_dev_mode"
            | "get_connected_monitors"
            | "get_system_colors"
            | "get_system_dark_mode"
            | "get_system_languages"
            | "state_get_settings"
            | "state_get_themes"
            | "state_get_widgets"
            | "state_get_plugins"
            | "state_get_icon_packs"
            | "state_get_performance_mode"
            | "aevora_appearance_get"
            | "get_system_disks"
            | "get_system_network"
            | "get_system_memory"
            | "get_system_cores"
            | "get_system_gpus"
            | "get_power_status"
            | "get_power_mode"
            | "get_batteries"
            | "get_network_internet_connection"
            | "get_media_sessions"
            | "get_media_devices"
            | "read_data_file"
            | "read_data_file_if_exists"
            | "write_data_file"
            | "run"
            | "open_file"
    )
}

fn settings_only(command: &str) -> bool {
    matches!(
        command,
        "app_exit"
            | "app_restart"
            | "set_auto_start"
            | "get_user_envs"
            | "set_widget_permissions"
            | "set_widget_permissions_if_unchanged"
            | "state_merge_settings"
            | "aevora_settings_archive"
            | "aevora_settings_export"
            | "state_set_plugin_placement"
            | "aevora_appearance_set_glass"
            | "aevora_appearance_set"
            | "aevora_open_windows_settings"
            | "aevora_set_desktop_mode"
            | "aevora_wallpaper_set"
            | "aevora_wallpaper_reset"
            | "aevora_desktop_edit_start"
            | "aevora_desktop_reset_layout"
            | "aevora_desktop_template"
            | "aevora_layout_apply"
            | "aevora_layout_capture"
            | "debug_open_dev_tools"
    )
}

#[cfg(test)]
mod tests {
    #[test]
    fn external_widgets_default_to_restricted_commands() {
        for cmd in [
            "shutdown",
            "show_qq_desktop_lyrics",
            "set_volume_level",
            "wlan_connect",
            "clipboard_get_data",
            "set_widget_permissions",
            "set_widget_permissions_if_unchanged",
            "state_merge_settings",
            "get_user_envs",
            "get_user_folder_content",
            "aevora_quick_settings_get",
            "aevora_quick_settings_set",
            "unknown",
        ] {
            assert!(!super::public_widget_command(cmd));
        }
        for cmd in ["get_self_token", "get_system_memory", "read_data_file"] {
            assert!(super::public_widget_command(cmd));
        }
    }

    #[test]
    fn sensitive_commands_are_reserved_without_blocking_widget_data() {
        for cmd in [
            "app_exit",
            "set_auto_start",
            "get_user_envs",
            "set_widget_permissions",
            "set_widget_permissions_if_unchanged",
            "state_merge_settings",
            "aevora_settings_archive",
            "aevora_settings_export",
            "state_set_plugin_placement",
            "aevora_wallpaper_set",
            "aevora_layout_apply",
        ] {
            assert!(super::settings_only(cmd));
        }
        for cmd in [
            "read_data_file",
            "write_data_file",
            "get_self_token",
            "aevora_appearance_get",
        ] {
            assert!(!super::settings_only(cmd));
        }
    }
}
