//! Allowlisted Windows Settings entry points and desktop-mode controls for the
//! Aevora settings window. No arbitrary URI or registry write is exposed here.

use crate::error::Result;

fn windows_settings_target(page: &str) -> Result<&'static str> {
    match page {
        "powersleep" => Ok("ms-settings:powersleep"),
        "multitasking" => Ok("ms-settings:multitasking"),
        "display" => Ok("ms-settings:display"),
        "sound" => Ok("ms-settings:sound"),
        "network" => Ok("ms-settings:network"),
        "bluetooth" => Ok("ms-settings:bluetooth"),
        "apps" => Ok("ms-settings:appsfeatures"),
        "startup" => Ok("ms-settings:startupapps"),
        "personalization" => Ok("ms-settings:personalization"),
        "colors" => Ok("ms-settings:colors"),
        "about" => Ok("ms-settings:about"),
        _ => Err("Unsupported Windows settings page".into()),
    }
}

impl crate::tauri_handlers::Handlers {
    pub fn aevora_open_windows_settings(page: String) -> Result<()> {
        crate::platform::shell::open(windows_settings_target(&page)?)
    }

    pub fn aevora_set_desktop_mode(active: bool) -> Result<()> {
        crate::aevora_tray::set_aevora_desktop(active)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn windows_settings_targets_are_allowlisted() {
        assert_eq!(
            windows_settings_target("multitasking").unwrap(),
            "ms-settings:multitasking"
        );
        assert_eq!(
            windows_settings_target("display").unwrap(),
            "ms-settings:display"
        );
        assert!(windows_settings_target("shell:startup").is_err());
        assert!(windows_settings_target("file:///c:/windows").is_err());
    }
}
