//! Aevora appearance preferences (glass surface opacity) shared across Aevora widgets and settings.
//! Stored in `aevora-appearance.json`; each webview reads it on load and the backend pushes
//! live updates to all open webviews through the `--aevora-glass` CSS custom property.

use std::{path::PathBuf, sync::LazyLock};

use serde::{Deserialize, Serialize};
use tauri::Manager;

use crate::{
    app::get_app_handle,
    utils::{atomic_write_file, constants::SEELEN_COMMON, lock_free::TracedMutex},
};

const MIN_GLASS_OPACITY: u32 = 40;
const MAX_GLASS_OPACITY: u32 = 100;

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct AppearanceSettings {
    #[serde(default = "default_version")]
    version: u32,
    #[serde(default = "default_glass_opacity")]
    glass_opacity: u32,
}

fn default_version() -> u32 {
    1
}

fn default_glass_opacity() -> u32 {
    MAX_GLASS_OPACITY
}

fn clamp_glass_opacity(opacity: u32) -> u32 {
    opacity.clamp(MIN_GLASS_OPACITY, MAX_GLASS_OPACITY)
}

/// CSS factor used by the widgets (`40%` -> `0.400`, `100%` -> `1.000`).
fn glass_factor(opacity: u32) -> f64 {
    (clamp_glass_opacity(opacity) as f64 / 100.0).clamp(0.4, 1.0)
}

impl Default for AppearanceSettings {
    fn default() -> Self {
        Self { version: 1, glass_opacity: default_glass_opacity() }
    }
}

impl AppearanceSettings {
    fn path() -> PathBuf {
        SEELEN_COMMON.app_data_dir().join("aevora-appearance.json")
    }

    fn load() -> Self {
        let mut settings: Self = std::fs::read(Self::path())
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();
        settings.version = 1;
        settings.glass_opacity = clamp_glass_opacity(settings.glass_opacity);
        settings
    }

    fn save(&self) -> crate::error::Result<()> {
        atomic_write_file(&Self::path(), &serde_json::to_vec_pretty(self)?)
    }
}

static APPEARANCE: LazyLock<TracedMutex<AppearanceSettings>> =
    LazyLock::new(|| TracedMutex::new(AppearanceSettings::load()));

fn apply_to_webviews(opacity: u32) {
    let factor = glass_factor(opacity);
    let script = format!(
        "(() => {{ const v = '{factor:.3}'; const apply = () => {{ if (document.documentElement) document.documentElement.style.setProperty('--aevora-glass', v); }}; apply(); document.addEventListener('DOMContentLoaded', apply, {{ once: true }}); }})()"
    );
    let app = get_app_handle();
    for (_, webview) in app.webview_windows() {
        let _ = webview.eval(script.clone());
    }
}

impl crate::tauri_handlers::Handlers {
    pub fn aevora_appearance_get() -> String {
        let opacity = APPEARANCE.lock().glass_opacity;
        serde_json::to_string(&serde_json::json!({
            "glassOpacity": opacity,
            "minGlassOpacity": MIN_GLASS_OPACITY,
            "maxGlassOpacity": MAX_GLASS_OPACITY,
        }))
        .unwrap_or_default()
    }

    pub fn aevora_appearance_set_glass(opacity: u32) -> crate::error::Result<()> {
        let opacity = clamp_glass_opacity(opacity);
        {
            let mut settings = APPEARANCE.lock();
            let mut snapshot = settings.clone();
            snapshot.glass_opacity = opacity;
            snapshot.save()?;
            *settings = snapshot;
        }
        apply_to_webviews(opacity);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_and_json_roundtrip_are_stable() {
        let from_empty: AppearanceSettings = serde_json::from_str("{}").unwrap();
        assert_eq!(from_empty.version, 1);
        assert_eq!(from_empty.glass_opacity, 100);

        let parsed: AppearanceSettings =
            serde_json::from_str(r#"{"version":9,"glassOpacity":65}"#).unwrap();
        assert_eq!(parsed.glass_opacity, 65);
        let stored = serde_json::to_string(&parsed).unwrap();
        assert!(stored.contains(r#""glassOpacity":65"#));
    }

    #[test]
    fn opacity_is_clamped_and_css_factor_stays_in_safe_range() {
        assert_eq!(clamp_glass_opacity(0), 40);
        assert_eq!(clamp_glass_opacity(39), 40);
        assert_eq!(clamp_glass_opacity(40), 40);
        assert_eq!(clamp_glass_opacity(65), 65);
        assert_eq!(clamp_glass_opacity(100), 100);
        assert_eq!(clamp_glass_opacity(200), 100);

        assert_eq!(glass_factor(0), 0.4);
        assert_eq!(glass_factor(40), 0.4);
        assert_eq!(glass_factor(65), 0.65);
        assert_eq!(glass_factor(100), 1.0);
        assert_eq!(glass_factor(200), 1.0);
    }
}
