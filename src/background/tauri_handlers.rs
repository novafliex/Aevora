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
    let dispatch: fn(tauri::ipc::Invoke<tauri::Wry>) -> bool = seelen_core::gen_tauri_invoke_handler!();
    app_builder.invoke_handler(move |invoke| {
        let command = invoke.message.command();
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

fn settings_only(command: &str) -> bool {
    matches!(
        command,
        "app_exit"
            | "app_restart"
            | "set_auto_start"
            | "get_user_envs"
            | "set_widget_permissions"
            | "aevora_settings_export"
            | "aevora_appearance_set_glass"
            | "aevora_wallpaper_set"
            | "aevora_wallpaper_reset"
            | "aevora_layout_apply"
            | "aevora_layout_capture"
            | "debug_open_dev_tools"
    )
}

#[cfg(test)]
mod tests {
    #[test]
    fn sensitive_commands_are_reserved_without_blocking_widget_data() {
        for cmd in [
            "app_exit",
            "set_auto_start",
            "get_user_envs",
            "set_widget_permissions",
            "aevora_settings_export",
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
