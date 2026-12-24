//! Small helper for Aevora settings import/export (JSON only).

use std::path::Path;

use crate::error::Result;

impl crate::tauri_handlers::Handlers {
    pub fn aevora_settings_export(path: String, content: String) -> Result<()> {
        let file = Path::new(&path);
        let is_json = file
            .extension()
            .and_then(|value| value.to_str())
            .is_some_and(|value| value.eq_ignore_ascii_case("json"));
        if !is_json {
            return Err("Settings export must be a .json file".into());
        }
        if content.len() > 4 * 1024 * 1024 {
            return Err("Settings export is too large".into());
        }
        if let Some(parent) = file.parent()
            && !parent.as_os_str().is_empty()
        {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::write(file, content)?;
        Ok(())
    }
}
