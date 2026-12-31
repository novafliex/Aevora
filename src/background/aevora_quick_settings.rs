//! Shared persistence for the Control Center quick-item layout.
//!
//! Both the quick-settings Svelte popup and the React settings window read and
//! write the same `data/seelen-quick-settings/quick-settings.json` file through
//! these commands, so there is only one configuration source.

use std::path::PathBuf;

use seelen_core::resource::WidgetId;

use crate::{
    error::Result,
    utils::{atomic_write_file, constants::SEELEN_COMMON},
};

const MAX_CONFIG_BYTES: usize = 64 * 1024;

fn config_path() -> PathBuf {
    SEELEN_COMMON
        .widget_data_dir(&WidgetId::from("@seelen/quick-settings".to_string()))
        .join("quick-settings.json")
}

fn validate_content(content: &str) -> std::result::Result<(), String> {
    if content.len() > MAX_CONFIG_BYTES {
        return Err("Control center configuration is too large".into());
    }
    let value: serde_json::Value = serde_json::from_str(content)
        .map_err(|error| format!("Invalid control center JSON: {error}"))?;
    let Some(object) = value.as_object() else {
        return Err("Control center configuration must be a JSON object".into());
    };
    if object.get("version").and_then(|value| value.as_u64()) != Some(2) {
        return Err("Unsupported control center configuration version".into());
    }
    if !object.get("items").is_some_and(|value| value.is_array()) {
        return Err("Control center configuration is missing items".into());
    }
    Ok(())
}

impl crate::tauri_handlers::Handlers {
    pub fn aevora_quick_settings_get() -> Result<String> {
        match std::fs::read_to_string(config_path()) {
            Ok(text) => Ok(text),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(String::new()),
            Err(error) => {
                Err(format!("Failed to read control center configuration: {error}").into())
            }
        }
    }

    pub fn aevora_quick_settings_set(content: String) -> Result<()> {
        validate_content(&content).map_err(crate::error::AppError::from)?;
        let path = config_path();
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        atomic_write_file(&path, content.as_bytes())?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_version_items_and_size() {
        assert!(validate_content(r#"{"version":2,"items":[]}"#).is_ok());
        assert!(validate_content(r#"{"version":1,"items":[]}"#).is_err());
        assert!(validate_content(r#"{"version":2}"#).is_err());
        assert!(validate_content("[]").is_err());
        assert!(validate_content("not json").is_err());
        let huge = format!(
            r#"{{"version":2,"items":[],"pad":"{}"}}"#,
            "x".repeat(MAX_CONFIG_BYTES)
        );
        assert!(validate_content(&huge).is_err());
    }
}
