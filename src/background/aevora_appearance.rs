//! Aevora appearance preferences shared across settings and desktop widgets.
//!
//! Stored in `aevora-appearance.json`. The global theme, accent and material
//! settings provide defaults; Dock and the media capsule can either inherit them or
//! use an independent appearance. Every webview receives the resolved CSS custom
//! properties before its own scripts run, and open windows are updated live through
//! the same `window.__aevoraApplyAppearance` hook.
//!
//! Materials are first-class `glass`, `minimal` and `bare`. The legacy names
//! `solid` and `none` are migrated to `minimal` and `bare` when settings load.
//! The canonical names, aliases and glass opacity coefficients come from
//! `src/shared/aevora-materials.json`, which the settings UI reads too.

use std::{collections::HashMap, path::PathBuf, sync::LazyLock};

use serde::{Deserialize, Serialize};
use tauri::Manager;

use crate::{
    app::get_app_handle,
    error::Result,
    utils::{atomic_write_file, constants::SEELEN_COMMON, lock_free::TracedMutex},
};

pub const MIN_GLASS_OPACITY: u32 = 40;
pub const MAX_GLASS_OPACITY: u32 = 100;
pub const MIN_PANEL_OPACITY: u32 = 40;
pub const MAX_PANEL_OPACITY: u32 = 100;
const MAX_BLUR: u32 = 40;
const MAX_PANEL_BLUR: u32 = 40;
const MAX_RADIUS: u32 = 32;
const MIN_MEDIA_WIDTH: u32 = 260;
const MAX_MEDIA_WIDTH: u32 = 426;
const CURRENT_VERSION: u32 = 4;

/// Shared with the settings frontend so Rust and TypeScript resolve the same material names.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MaterialSpec {
    current_version: u32,
    default: String,
    materials: Vec<String>,
    aliases: HashMap<String, String>,
    glass: GlassSpec,
    minimal: MinimalSpec,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct GlassSpec {
    widget_alpha_base: f64,
    widget_alpha_range: f64,
    panel_alpha_base: f64,
    panel_alpha_range: f64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct MinimalSpec {
    min_alpha: u32,
}

static MATERIAL_SPEC: LazyLock<MaterialSpec> = LazyLock::new(|| {
    let spec: MaterialSpec = serde_json::from_str(include_str!("../shared/aevora-materials.json"))
        .expect("src/shared/aevora-materials.json must be valid material spec");
    assert_eq!(
        spec.current_version, CURRENT_VERSION,
        "src/shared/aevora-materials.json version must match CURRENT_VERSION"
    );
    spec
});

/// Returns the canonical material name for a raw value. Legacy names (`solid`, `none`)
/// are mapped through the shared alias table; unknown values fall back to the default.
fn canonical_material(value: &str) -> String {
    let spec = &*MATERIAL_SPEC;
    let trimmed = value.trim().to_ascii_lowercase();
    let candidate = spec
        .aliases
        .get(&trimmed)
        .map(String::as_str)
        .unwrap_or(trimmed.as_str());
    if spec.materials.iter().any(|name| name == candidate) {
        candidate.to_string()
    } else {
        spec.default.clone()
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct ComponentAppearance {
    /// When true the component follows the global glass opacity/material.
    pub inherit: bool,
    pub opacity: u32,
    pub blur: u32,
    pub radius: u32,
    /// `glass`, `minimal` or `bare` (legacy `solid`/`none` are migrated).
    pub material: String,
    pub border: bool,
    pub shadow: bool,
    /// Media capsule width in logical pixels. Ignored by the Dock capsule.
    pub width: u32,
}

impl Default for ComponentAppearance {
    fn default() -> Self {
        Self {
            inherit: false,
            opacity: 86,
            blur: 16,
            radius: 18,
            material: "glass".into(),
            border: true,
            shadow: true,
            width: 396,
        }
    }
}

impl ComponentAppearance {
    fn sanitize(&mut self) {
        self.opacity = self.opacity.clamp(MIN_GLASS_OPACITY, MAX_GLASS_OPACITY);
        self.blur = self.blur.min(MAX_BLUR);
        self.radius = self.radius.min(MAX_RADIUS);
        self.material = canonical_material(&self.material);
        self.width = self.width.clamp(MIN_MEDIA_WIDTH, MAX_MEDIA_WIDTH);
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AppearanceSettings {
    #[serde(default = "default_version")]
    pub version: u32,
    /// `system`, `light` or `dark`.
    pub theme_mode: String,
    pub accent: String,
    pub glass_opacity: u32,
    /// `glass`, `minimal` or `bare` (legacy `solid`/`none` are migrated).
    pub glass_material: String,
    pub font_family: String,
    /// `line` or `filled`.
    pub icon_style: String,
    /// `full`, `reduced` or `off`.
    pub animation: String,
    /// `glass-dark`, `glass-light` or `minimal-flat`.
    #[serde(default = "default_panel_preset")]
    pub panel_preset: String,
    /// Opacity percentage of the shared popover surface (40..100).
    #[serde(default = "default_panel_opacity")]
    pub panel_opacity: u32,
    /// Backdrop blur in logical pixels (0..40); ignored by minimal-flat.
    #[serde(default = "default_panel_blur")]
    pub panel_blur: u32,
    /// `compact` or `standard` information density.
    #[serde(default = "default_density")]
    pub density: String,
    pub onboarding_done: bool,
    pub dock: ComponentAppearance,
    pub media: ComponentAppearance,
}

fn default_version() -> u32 {
    CURRENT_VERSION
}

pub(crate) fn default_glass_opacity() -> u32 {
    MAX_GLASS_OPACITY
}

fn default_panel_preset() -> String {
    "glass-dark".into()
}

fn default_panel_opacity() -> u32 {
    76
}

fn default_panel_blur() -> u32 {
    18
}

fn default_density() -> String {
    "standard".into()
}

impl Default for AppearanceSettings {
    fn default() -> Self {
        Self {
            version: CURRENT_VERSION,
            theme_mode: "system".into(),
            accent: "#e05252".into(),
            glass_opacity: default_glass_opacity(),
            glass_material: "glass".into(),
            font_family: String::new(),
            icon_style: "line".into(),
            animation: "full".into(),
            panel_preset: default_panel_preset(),
            panel_opacity: default_panel_opacity(),
            panel_blur: default_panel_blur(),
            density: default_density(),
            onboarding_done: false,
            dock: ComponentAppearance::default(),
            media: ComponentAppearance::default(),
        }
    }
}

fn sanitize_panel_preset(value: &str) -> String {
    match value.trim().to_ascii_lowercase().as_str() {
        "glass-light" => "glass-light".into(),
        "minimal-flat" => "minimal-flat".into(),
        _ => "glass-dark".into(),
    }
}

fn sanitize_density(value: &str) -> String {
    match value.trim().to_ascii_lowercase().as_str() {
        "compact" => "compact".into(),
        _ => "standard".into(),
    }
}

fn sanitize_theme_mode(value: &str) -> String {
    match value.trim().to_ascii_lowercase().as_str() {
        "light" => "light".into(),
        "dark" => "dark".into(),
        _ => "system".into(),
    }
}

fn sanitize_animation(value: &str) -> String {
    match value.trim().to_ascii_lowercase().as_str() {
        "reduced" => "reduced".into(),
        "off" => "off".into(),
        _ => "full".into(),
    }
}

fn sanitize_icon_style(value: &str) -> String {
    match value.trim().to_ascii_lowercase().as_str() {
        "filled" => "filled".into(),
        _ => "line".into(),
    }
}

fn is_valid_accent(value: &str) -> bool {
    let value = value.trim();
    value.len() == 7
        && value.starts_with('#')
        && value[1..].chars().all(|ch| ch.is_ascii_hexdigit())
}

fn sanitize_font_family(value: &str) -> String {
    let cleaned: String = value
        .trim()
        .chars()
        .filter(|ch| ch.is_ascii_alphanumeric() || matches!(ch, ' ' | '-' | '_' | ','))
        .take(120)
        .collect();
    cleaned.split_whitespace().collect::<Vec<_>>().join(" ")
}

impl AppearanceSettings {
    fn sanitize(&mut self) {
        self.version = CURRENT_VERSION;
        self.theme_mode = sanitize_theme_mode(&self.theme_mode);
        self.accent = if is_valid_accent(&self.accent) {
            self.accent.trim().to_ascii_lowercase()
        } else {
            "#e05252".into()
        };
        self.glass_opacity = self
            .glass_opacity
            .clamp(MIN_GLASS_OPACITY, MAX_GLASS_OPACITY);
        self.glass_material = canonical_material(&self.glass_material);
        self.font_family = sanitize_font_family(&self.font_family);
        self.icon_style = sanitize_icon_style(&self.icon_style);
        self.animation = sanitize_animation(&self.animation);
        self.panel_preset = sanitize_panel_preset(&self.panel_preset);
        self.panel_opacity = self
            .panel_opacity
            .clamp(MIN_PANEL_OPACITY, MAX_PANEL_OPACITY);
        self.panel_blur = self.panel_blur.min(MAX_PANEL_BLUR);
        self.density = sanitize_density(&self.density);
        self.dock.sanitize();
        self.media.sanitize();
    }

    fn path() -> PathBuf {
        SEELEN_COMMON.app_data_dir().join("aevora-appearance.json")
    }

    fn load() -> Self {
        let parsed = std::fs::read(Self::path())
            .ok()
            .and_then(|bytes| serde_json::from_slice::<Self>(&bytes).ok());
        let mut settings = parsed.unwrap_or_default();
        settings.sanitize();
        settings
    }

    fn save(&self) -> Result<()> {
        let bytes = serde_json::to_vec_pretty(self)?;
        atomic_write_file(&Self::path(), &bytes)
    }

    fn apply_patch(&mut self, patch: AppearancePatch) -> std::result::Result<(), String> {
        if let Some(value) = patch.theme_mode {
            self.theme_mode = value;
        }
        if let Some(value) = patch.accent {
            if !is_valid_accent(&value) {
                return Err("Accent color must be a #RRGGBB value".into());
            }
            self.accent = value;
        }
        if let Some(value) = patch.glass_opacity {
            self.glass_opacity = value;
        }
        if let Some(value) = patch.glass_material {
            self.glass_material = value;
        }
        if let Some(value) = patch.font_family {
            self.font_family = value;
        }
        if let Some(value) = patch.icon_style {
            self.icon_style = value;
        }
        if let Some(value) = patch.animation {
            self.animation = value;
        }
        if let Some(value) = patch.panel_preset {
            self.panel_preset = value;
        }
        if let Some(value) = patch.panel_opacity {
            self.panel_opacity = value;
        }
        if let Some(value) = patch.panel_blur {
            self.panel_blur = value;
        }
        if let Some(value) = patch.density {
            self.density = value;
        }
        if let Some(value) = patch.onboarding_done {
            self.onboarding_done = value;
        }
        if let Some(component) = patch.dock {
            apply_component_patch(&mut self.dock, component);
        }
        if let Some(component) = patch.media {
            apply_component_patch(&mut self.media, component);
        }
        self.sanitize();
        Ok(())
    }
}

fn apply_component_patch(target: &mut ComponentAppearance, patch: ComponentPatch) {
    if let Some(value) = patch.inherit {
        target.inherit = value;
    }
    if let Some(value) = patch.opacity {
        target.opacity = value;
    }
    if let Some(value) = patch.blur {
        target.blur = value;
    }
    if let Some(value) = patch.radius {
        target.radius = value;
    }
    if let Some(value) = patch.material {
        target.material = value;
    }
    if let Some(value) = patch.border {
        target.border = value;
    }
    if let Some(value) = patch.shadow {
        target.shadow = value;
    }
    if let Some(value) = patch.width {
        target.width = value;
    }
}

#[derive(Debug, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct ComponentPatch {
    inherit: Option<bool>,
    opacity: Option<u32>,
    blur: Option<u32>,
    radius: Option<u32>,
    material: Option<String>,
    border: Option<bool>,
    shadow: Option<bool>,
    width: Option<u32>,
}

#[derive(Debug, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
struct AppearancePatch {
    theme_mode: Option<String>,
    accent: Option<String>,
    glass_opacity: Option<u32>,
    glass_material: Option<String>,
    font_family: Option<String>,
    icon_style: Option<String>,
    animation: Option<String>,
    panel_preset: Option<String>,
    panel_opacity: Option<u32>,
    panel_blur: Option<u32>,
    density: Option<String>,
    onboarding_done: Option<bool>,
    dock: Option<ComponentPatch>,
    media: Option<ComponentPatch>,
}

static APPEARANCE: LazyLock<TracedMutex<AppearanceSettings>> =
    LazyLock::new(|| TracedMutex::new(AppearanceSettings::load()));

/// CSS factor used by the optional Aevora widgets (`40%` -> `0.400`, `100%` -> `1.000`).
#[cfg(test)]
pub fn glass_factor(opacity: u32) -> f64 {
    (opacity.clamp(MIN_GLASS_OPACITY, MAX_GLASS_OPACITY) as f64 / 100.0).clamp(0.4, 1.0)
}

fn apply_to_webviews(settings: &AppearanceSettings) {
    let payload = match serde_json::to_string(settings) {
        Ok(payload) => payload,
        Err(error) => {
            log::warn!("aevora appearance: failed to serialize settings: {error}");
            return;
        }
    };
    let script = format!(
        "(() => {{ const next = {payload}; if (typeof window.__aevoraApplyAppearance === 'function') {{ window.__aevoraApplyAppearance(next); }} }})()"
    );
    let app = get_app_handle();
    for (_, webview) in app.webview_windows() {
        let _ = webview.eval(script.clone());
    }
}

/// Script injected into every widget window before page scripts execute. It only
/// writes CSS custom properties / data attributes; it never reads local files.
pub fn bootstrap_script() -> String {
    bootstrap_script_for(&APPEARANCE.lock())
}

fn bootstrap_script_for(settings: &AppearanceSettings) -> String {
    let initial = serde_json::to_string(settings).unwrap_or_else(|_| "{}".into());
    let spec = &*MATERIAL_SPEC;
    let material_spec = serde_json::json!({
        "default": spec.default.clone(),
        "materials": spec.materials.clone(),
        "aliases": spec.aliases.clone(),
        "glass": {
            "widgetAlphaBase": spec.glass.widget_alpha_base,
            "widgetAlphaRange": spec.glass.widget_alpha_range,
            "panelAlphaBase": spec.glass.panel_alpha_base,
            "panelAlphaRange": spec.glass.panel_alpha_range,
        },
        "minimal": {
            "minAlpha": spec.minimal.min_alpha,
        },
    })
    .to_string();
    let template = r#"(() => {
  const initial = __AEVORA_INITIAL__;
  const spec = __AEVORA_MATERIAL_SPEC__;
  const clamp = (value, min, max, fallback) => {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
  };
  const hex = (value, fallback) => typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
  const material = (value) => {
    const raw = typeof value === 'string' ? value.trim().toLowerCase() : '';
    const mapped = Object.prototype.hasOwnProperty.call(spec.aliases, raw) ? spec.aliases[raw] : raw;
    return spec.materials.includes(mapped) ? mapped : spec.default;
  };
  const animations = new Set(['full', 'reduced', 'off']);
  const darkGrays = { 25: '18%', 50: '21%', 75: '24%', 100: '27%', 200: '36%', 300: '45%', 400: '54%', 500: '63%', 600: '72%', 700: '79%', 800: '86%', 900: '92%' };
  const lightGrays = { 25: '99%', 50: '96%', 75: '93%', 100: '90%', 200: '81%', 300: '72%', 400: '63%', 500: '54%', 600: '45%', 700: '36%', 800: '27%', 900: '18%' };
  const setStyle = (id, css) => {
    if (typeof document === 'undefined') return;
    const parent = document.head || document.documentElement;
    if (!parent) return;
    let style = document.getElementById(id);
    if (!style) {
      style = document.createElement('style');
      style.id = id;
      parent.appendChild(style);
    }
    if (style.textContent !== css) style.textContent = css;
  };
  const apply = (settings) => {
    if (!settings || typeof document === 'undefined') return;
    const root = document.documentElement;
    if (!root) return;
    const prefersDark = typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : true;
    const themeMode = settings.themeMode === 'light' || settings.themeMode === 'dark' ? settings.themeMode : 'system';
    const mode = themeMode === 'system' ? (prefersDark ? 'dark' : 'light') : themeMode;
    const dark = mode === 'dark';
    const accent = hex(settings.accent, '#e05252');
    const glassOpacity = Math.round(clamp(settings.glassOpacity, 40, 100, 100));
    const glassMaterial = material(settings.glassMaterial);
    const surface = dark ? '#111214' : '#f2f3f5';
    const borderColor = dark ? 'rgba(255,255,255,0.16)' : 'rgba(20,24,32,0.12)';
    const shadowColor = dark ? '0 10px 28px rgba(0,0,0,0.28)' : '0 10px 28px rgba(20,24,32,0.12)';
    const animation = animations.has(settings.animation) ? settings.animation : 'full';
    const panelPreset = settings.panelPreset === 'glass-light' || settings.panelPreset === 'minimal-flat'
      ? settings.panelPreset
      : 'glass-dark';
    const panelOpacity = Math.round(clamp(settings.panelOpacity, 40, 100, 76));
    const panelBlur = Math.round(clamp(settings.panelBlur, 0, 40, 18));
    const density = settings.density === 'compact' ? 'compact' : 'standard';

    root.dataset.aevoraTheme = mode;
    root.dataset.aevoraThemeMode = themeMode;
    root.dataset.aevoraMaterial = glassMaterial;
    root.dataset.aevoraAnimation = animation;
    root.dataset.aevoraPanelPreset = panelPreset;
    root.dataset.aevoraDensity = density;
    root.style.colorScheme = mode;

    // Keep the upstream theme variables in sync with Aevora's global appearance.
    // Inline declarations win over the per-theme stylesheets and media queries, so
    // Dock, top bar, quick settings, tray, popups and menus share one visual system.
    const grays = dark ? darkGrays : lightGrays;
    for (const key of Object.keys(grays)) {
      root.style.setProperty('--color-gray-' + key, 'oklch(' + grays[key] + ' 0 0)');
    }
    root.style.setProperty('--color-white', dark ? 'oklch(0% 0 0)' : 'oklch(100% 0 0)');
    root.style.setProperty('--color-black', dark ? 'oklch(100% 0 0)' : 'oklch(0% 0 0)');
    root.style.setProperty('--system-accent-color', accent);
    root.style.setProperty('--system-accent-light-color', 'color-mix(in srgb, ' + accent + ' 82%, white)');
    root.style.setProperty('--system-accent-lighter-color', 'color-mix(in srgb, ' + accent + ' 65%, white)');
    root.style.setProperty('--system-accent-lightest-color', 'color-mix(in srgb, ' + accent + ' 45%, white)');
    root.style.setProperty('--system-accent-dark-color', 'color-mix(in srgb, ' + accent + ' 82%, black)');
    root.style.setProperty('--system-accent-darker-color', 'color-mix(in srgb, ' + accent + ' 65%, black)');
    root.style.setProperty('--system-accent-darkest-color', 'color-mix(in srgb, ' + accent + ' 45%, black)');
    root.style.setProperty('--slu-std-ui-color', accent);
    root.style.setProperty('--slu-std-ui-fg-color', '#ffffff');
    root.style.setProperty('--slu-std-ui-hover-color', 'color-mix(in srgb, ' + accent + ' 84%, white)');
    root.style.setProperty('--slu-std-ui-hover-overlay', 'color-mix(in srgb, ' + accent + ' 20%, transparent)');
    root.style.setProperty('--slu-std-ui-pressed-overlay', 'color-mix(in srgb, ' + accent + ' 30%, transparent)');
    root.style.setProperty('--slu-std-ui-selected-overlay', 'color-mix(in srgb, ' + accent + ' 10%, transparent)');

    root.style.setProperty('--aevora-accent', accent);
    root.style.setProperty('--aevora-accent-hover', 'color-mix(in srgb, ' + accent + ' 86%, white)');
    root.style.setProperty('--aevora-accent-pressed', 'color-mix(in srgb, ' + accent + ' 82%, black)');
    root.style.setProperty('--aevora-accent-soft', 'color-mix(in srgb, ' + accent + ' 14%, transparent)');
    root.style.setProperty('--aevora-accent-line', 'color-mix(in srgb, ' + accent + ' 55%, transparent)');
    root.style.setProperty('--aevora-surface-solid', surface);
    root.style.setProperty('--aevora-glass', (glassOpacity / 100).toFixed(3));
    root.style.setProperty('--aevora-glass-opacity', glassOpacity + '%');

    const font = typeof settings.fontFamily === 'string' && settings.fontFamily.trim()
      ? '"' + settings.fontFamily.replace(/[^A-Za-z0-9 _,-]/g, '') + '", "Segoe UI", "Microsoft YaHei UI", sans-serif'
      : '"Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei UI", sans-serif';
    root.style.setProperty('--aevora-font', font);
    setStyle('aevora-interface-font', 'html, body { font-family: var(--aevora-font) !important; }');

    const motion = animation === 'off'
      ? '*, *::before, *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; }'
      : animation === 'reduced'
      ? '*, *::before, *::after { animation-duration: 1ms !important; animation-iteration-count: 1 !important; transition-duration: 1ms !important; scroll-behavior: auto !important; }'
      : '';
    setStyle('aevora-interface-motion', motion);

    // Optional Aevora desktop widgets (notes, todo, calendar, performance, focus)
    // consume these tokens instead of hardcoding a single material treatment.
    // Glass keeps translucent depth, Minimal flattens to a near-opaque surface and
    // Bare drops the backing completely (text and icons only).
    const widgetAlpha = spec.glass.widgetAlphaBase + spec.glass.widgetAlphaRange * (glassOpacity / 100);
    const widgetBackground = glassMaterial === 'bare'
      ? 'transparent'
      : glassMaterial === 'minimal'
      ? 'rgb(17 18 21 / 0.97)'
      : 'rgb(17 18 21 / ' + widgetAlpha.toFixed(3) + ')';
    root.style.setProperty('--aevora-widget-bg', widgetBackground);
    root.style.setProperty('--aevora-widget-border', glassMaterial === 'bare' ? 'transparent' : 'rgb(255 255 255 / 17%)');
    root.style.setProperty('--aevora-widget-shadow', glassMaterial === 'bare'
      ? 'none'
      : glassMaterial === 'minimal'
      ? 'inset 0 1px 0 rgba(255,255,255,0.08)'
      : 'inset 0 1px 0 #ffffff17, inset 0 -8px 22px #00000016');
    root.style.setProperty('--aevora-widget-blur', glassMaterial === 'glass' ? '16px' : '0px');

    // Shared top-bar popovers (quick settings, media, notifications, network, Bluetooth,
    // keyboard, tray, calendar) consume these variables. Presets share one component tree.
    const panelDark = panelPreset === 'glass-dark' ? true : panelPreset === 'glass-light' ? false : dark;
    let panelSurface = panelPreset === 'glass-light'
      ? '#f4f5f7'
      : panelPreset === 'minimal-flat'
      ? (panelDark ? '#1a1b1e' : '#f5f6f8')
      : '#141518';
    let panelAlpha;
    let panelBlurPx;
    if (glassMaterial === 'bare') {
      panelAlpha = 0;
      panelBlurPx = 0;
    } else if (glassMaterial === 'minimal') {
      panelSurface = panelDark ? '#1a1b1e' : '#f5f6f8';
      panelAlpha = 0.97;
      panelBlurPx = 0;
    } else if (panelPreset === 'minimal-flat') {
      panelAlpha = 0.97;
      panelBlurPx = 0;
    } else {
      panelAlpha = spec.glass.panelAlphaBase + spec.glass.panelAlphaRange * (panelOpacity / 100);
      panelBlurPx = panelBlur;
    }
    const panelPct = Math.round(panelAlpha * 100);
    const panelCompact = density === 'compact';
    root.style.setProperty('--aevora-panel-bg', glassMaterial === 'bare'
      ? 'transparent'
      : 'color-mix(in srgb, ' + panelSurface + ' ' + panelPct + '%, transparent)');
    root.style.setProperty('--aevora-panel-solid', panelSurface);
    root.style.setProperty('--aevora-panel-fg', panelDark ? '#f4f5f7' : '#17191e');
    root.style.setProperty('--aevora-panel-fg-secondary', panelDark ? 'rgba(244,245,247,0.72)' : 'rgba(23,25,30,0.68)');
    root.style.setProperty('--aevora-panel-fg-muted', panelDark ? 'rgba(244,245,247,0.48)' : 'rgba(23,25,30,0.46)');
    root.style.setProperty('--aevora-panel-surface', panelDark ? 'rgba(255,255,255,0.065)' : 'rgba(15,23,42,0.055)');
    root.style.setProperty('--aevora-panel-surface-hover', panelDark ? 'rgba(255,255,255,0.10)' : 'rgba(15,23,42,0.085)');
    root.style.setProperty('--aevora-panel-border', glassMaterial === 'bare'
      ? 'transparent'
      : (glassMaterial === 'minimal' || panelPreset === 'minimal-flat')
      ? (panelDark ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.16)')
      : (panelDark ? 'rgba(255,255,255,0.11)' : 'rgba(15,23,42,0.10)'));
    root.style.setProperty('--aevora-panel-shadow', glassMaterial === 'bare'
      ? 'none'
      : (glassMaterial === 'minimal' || panelPreset === 'minimal-flat')
      ? (panelDark ? '0 6px 18px rgba(0,0,0,0.22)' : '0 6px 18px rgba(15,23,42,0.10)')
      : (panelDark
        ? '0 16px 40px rgba(0,0,0,0.36), inset 0 1px 0 rgba(255,255,255,0.06)'
        : '0 16px 40px rgba(15,23,42,0.14), inset 0 1px 0 rgba(255,255,255,0.55)')));
    root.style.setProperty('--aevora-panel-blur', panelBlurPx + 'px');
    root.style.setProperty('--aevora-panel-backdrop', panelBlurPx <= 0 ? 'none' : 'blur(' + panelBlurPx + 'px) saturate(1.18)');
    root.style.setProperty('--aevora-panel-radius', '18px');
    root.style.setProperty('--aevora-panel-control-radius', '11px');
    root.style.setProperty('--aevora-panel-padding', panelCompact ? '12px' : '14px');
    root.style.setProperty('--aevora-panel-gap', panelCompact ? '8px' : '10px');
    root.style.setProperty('--aevora-panel-width', '340px');
    root.style.setProperty('--aevora-panel-font-size', panelCompact ? '12.5px' : '13px');
    root.style.setProperty('--aevora-panel-title-size', '16px');
    root.style.setProperty('--aevora-panel-duration', animation === 'off' ? '0ms' : animation === 'reduced' ? '1ms' : '150ms');
    root.style.setProperty('--aevora-panel-accent', accent);
    root.style.setProperty('--aevora-panel-accent-soft', 'color-mix(in srgb, ' + accent + ' 15%, transparent)');
    root.style.setProperty('--aevora-panel-accent-line', 'color-mix(in srgb, ' + accent + ' 52%, transparent)');
    root.style.setProperty('--aevora-panel-surface-active', 'color-mix(in srgb, ' + accent + ' 18%, ' + (panelDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.06)') + ')');
    root.style.setProperty('--aevora-panel-track', panelDark ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.14)');

    const component = (name, value, fallbackWidth) => {
      const valueObject = value || {};
      const inherit = valueObject.inherit === true;
      const opacity = Math.round(clamp(inherit ? glassOpacity : valueObject.opacity, 40, 100, 86));
      const blur = Math.round(clamp(valueObject.blur, 0, 40, 16));
      const radius = Math.round(clamp(valueObject.radius, 0, 32, 18));
      const mat = inherit ? glassMaterial : material(valueObject.material);
      const border = valueObject.border !== false;
      const shadow = valueObject.shadow !== false;
      const percentage = mat === 'minimal' ? Math.max(opacity, spec.minimal.minAlpha) : opacity;
      const background = mat === 'bare'
        ? 'transparent'
        : 'color-mix(in srgb, var(--slu-std-bg-color, ' + surface + ') ' + percentage + '%, transparent)';
      root.style.setProperty('--aevora-' + name + '-bg', background);
      root.style.setProperty('--aevora-' + name + '-opacity', opacity + '%');
      root.style.setProperty('--aevora-' + name + '-blur', (mat === 'glass' ? blur : 0) + 'px');
      root.style.setProperty('--aevora-' + name + '-radius', radius + 'px');
      root.style.setProperty('--aevora-' + name + '-border', mat === 'bare' || !border ? '0 solid transparent' : '1px solid ' + borderColor);
      root.style.setProperty('--aevora-' + name + '-shadow', mat === 'bare' || !shadow
        ? 'none'
        : mat === 'minimal'
        ? shadowColor
        : 'inset 0 1px 0 rgba(255,255,255,0.10), ' + shadowColor);
      root.dataset['aevora' + name[0].toUpperCase() + name.slice(1) + 'Material'] = mat;
      if (fallbackWidth) {
        root.style.setProperty('--aevora-' + name + '-width', Math.round(clamp(valueObject.width, 260, 426, fallbackWidth)) + 'px');
      }
    };
    component('dock', settings.dock, 0);
    component('media', settings.media, 396);
  };

  window.__aevoraLastAppearance = initial;
  window.__aevoraApplyAppearance = (next) => {
    const value = next || window.__aevoraLastAppearance || initial;
    window.__aevoraLastAppearance = value;
    apply(value);
  };
  apply(initial);
  if (!window.__aevoraAppearanceBound) {
    window.__aevoraAppearanceBound = true;
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => apply(window.__aevoraLastAppearance || initial), { once: true });
    }
    if (typeof window.matchMedia === 'function') {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      const refresh = () => {
        const current = window.__aevoraLastAppearance || initial;
        if (current.themeMode === 'system' || !current.themeMode) apply(current);
      };
      if (media.addEventListener) media.addEventListener('change', refresh);
      else if (media.addListener) media.addListener(refresh);
    }
  }
})();"#;
    template
        .replace("__AEVORA_INITIAL__", &initial)
        .replace("__AEVORA_MATERIAL_SPEC__", &material_spec)
}

impl crate::tauri_handlers::Handlers {
    pub fn aevora_appearance_get() -> String {
        let mut value = serde_json::to_value(&*APPEARANCE.lock()).unwrap_or_default();
        if let Some(object) = value.as_object_mut() {
            object.insert("minGlassOpacity".into(), MIN_GLASS_OPACITY.into());
            object.insert("maxGlassOpacity".into(), MAX_GLASS_OPACITY.into());
            object.insert("minPanelOpacity".into(), MIN_PANEL_OPACITY.into());
            object.insert("maxPanelOpacity".into(), MAX_PANEL_OPACITY.into());
            object.insert("maxPanelBlur".into(), MAX_PANEL_BLUR.into());
            object.insert("maxBlur".into(), MAX_BLUR.into());
            object.insert("maxRadius".into(), MAX_RADIUS.into());
            object.insert("minMediaWidth".into(), MIN_MEDIA_WIDTH.into());
            object.insert("maxMediaWidth".into(), MAX_MEDIA_WIDTH.into());
        }
        serde_json::to_string(&value).unwrap_or_default()
    }

    pub fn aevora_appearance_set(patch: String) -> Result<()> {
        let patch: AppearancePatch = serde_json::from_str(&patch)
            .map_err(|error| format!("Invalid appearance settings: {error}"))?;
        update_appearance(|settings| settings.apply_patch(patch))
    }

    pub fn aevora_appearance_set_glass(opacity: u32) -> Result<()> {
        update_appearance(|settings| {
            settings.glass_opacity = opacity;
            settings.sanitize();
            Ok(())
        })
    }
}

fn update_appearance(
    change: impl FnOnce(&mut AppearanceSettings) -> std::result::Result<(), String>,
) -> Result<()> {
    let snapshot = {
        let mut settings = APPEARANCE.lock();
        let mut snapshot = settings.clone();
        change(&mut snapshot).map_err(crate::error::AppError::from)?;
        snapshot.save()?;
        *settings = snapshot.clone();
        snapshot
    };
    apply_to_webviews(&snapshot);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_and_legacy_json_roundtrip_are_stable() {
        let from_empty: AppearanceSettings = serde_json::from_str("{}").unwrap();
        assert_eq!(from_empty.version, CURRENT_VERSION);
        assert_eq!(from_empty.glass_opacity, 100);
        assert_eq!(from_empty.theme_mode, "system");
        assert_eq!(from_empty.accent, "#e05252");
        assert_eq!(from_empty.panel_preset, "glass-dark");
        assert_eq!(from_empty.panel_opacity, 76);
        assert_eq!(from_empty.panel_blur, 18);
        assert_eq!(from_empty.density, "standard");
        assert_eq!(from_empty.dock.opacity, 86);
        assert!(!from_empty.dock.inherit);

        let parsed: AppearanceSettings =
            serde_json::from_str(r#"{"version":2,"glassOpacity":65}"#).unwrap();
        let mut parsed = parsed;
        parsed.sanitize();
        assert_eq!(parsed.version, CURRENT_VERSION);
        assert_eq!(parsed.glass_opacity, 65);
        assert_eq!(parsed.panel_preset, "glass-dark");
        assert_eq!(parsed.dock.opacity, 86);
        let stored = serde_json::to_string(&parsed).unwrap();
        assert!(stored.contains(r#""glassOpacity":65"#));
        assert!(stored.contains(r#""panelPreset":"glass-dark""#));
        assert!(stored.contains(r#""dock":{"#));
    }

    #[test]
    fn opacity_is_clamped_and_css_factor_stays_in_safe_range() {
        assert_eq!(glass_factor(0), 0.4);
        assert_eq!(glass_factor(39), 0.4);
        assert_eq!(glass_factor(65), 0.65);
        assert_eq!(glass_factor(100), 1.0);
        assert_eq!(glass_factor(200), 1.0);
    }

    #[test]
    fn patch_updates_components_validates_accent_and_sanitizes() {
        let mut settings = AppearanceSettings::default();
        let patch: AppearancePatch = serde_json::from_value(serde_json::json!({
            "themeMode": "dark",
            "glassOpacity": 999,
            "fontFamily": "Inter; color:red } body { display:none",
            "panelPreset": "unknown",
            "panelOpacity": 5,
            "panelBlur": 999,
            "density": "huge",
            "onboardingDone": true,
            "dock": { "inherit": false, "opacity": 5, "blur": 100, "radius": 64, "material": "solid", "width": 100 },
            "media": { "inherit": true, "width": 1000 }
        }))
        .unwrap();
        settings.apply_patch(patch).unwrap();
        assert_eq!(settings.theme_mode, "dark");
        assert_eq!(settings.glass_opacity, 100);
        assert_eq!(settings.font_family, "Inter colorred body displaynone");
        assert_eq!(settings.panel_preset, "glass-dark");
        assert_eq!(settings.panel_opacity, 40);
        assert_eq!(settings.panel_blur, 40);
        assert_eq!(settings.density, "standard");
        assert!(settings.onboarding_done);
        assert_eq!(settings.dock.opacity, 40);
        assert_eq!(settings.dock.blur, 40);
        assert_eq!(settings.dock.radius, 32);
        assert_eq!(settings.dock.material, "minimal");
        assert_eq!(settings.dock.width, 260);
        assert_eq!(settings.media.width, 426);
        assert!(settings.media.inherit);

        let invalid: AppearancePatch =
            serde_json::from_value(serde_json::json!({ "accent": "red" })).unwrap();
        assert!(settings.apply_patch(invalid).is_err());
    }

    #[test]
    fn bootstrap_script_contains_resolved_component_variables() {
        let script = bootstrap_script_for(&AppearanceSettings::default());
        assert!(script.contains("__aevoraApplyAppearance"));
        assert!(script.contains("--aevora-"));
        assert!(script.contains("'dock'"));
        assert!(script.contains("'media'"));
        assert!(script.contains("--aevora-glass"));
        assert!(script.contains("themeMode"));
        assert!(script.contains("--system-accent-color"));
        assert!(script.contains("--color-gray-"));
        assert!(script.contains("--aevora-widget-bg"));
        assert!(script.contains("--aevora-panel-bg"));
        assert!(script.contains("--aevora-panel-backdrop"));
        assert!(script.contains("--aevora-panel-border"));
        assert!(script.contains("aevoraPanelPreset"));
        assert!(script.contains("aevoraDensity"));
        assert!(script.contains("minimal-flat"));
        assert!(script.contains("aevora-interface-font"));
        assert!(script.contains("--aevora-widget-blur"));
        assert!(!script.contains("__AEVORA_INITIAL__"));
        assert!(!script.contains("__AEVORA_MATERIAL_SPEC__"));
    }

    #[test]
    fn shared_material_spec_matches_backend_version_and_migrates_legacy_names() {
        let spec = &*MATERIAL_SPEC;
        assert_eq!(spec.current_version, CURRENT_VERSION);
        assert_eq!(spec.default, "glass");
        assert_eq!(canonical_material(" Glass "), "glass");
        assert_eq!(canonical_material("solid"), "minimal");
        assert_eq!(canonical_material("none"), "bare");
        assert_eq!(canonical_material("minimal"), "minimal");
        assert_eq!(canonical_material("bare"), "bare");
        assert_eq!(canonical_material("unknown"), "glass");
        assert_eq!(spec.minimal.min_alpha, 94);

        let mut legacy: AppearanceSettings = serde_json::from_str(
            r#"{"version":3,"glassMaterial":"solid","dock":{"material":"none","inherit":false}}"#,
        )
        .unwrap();
        legacy.sanitize();
        assert_eq!(legacy.version, 4);
        assert_eq!(legacy.glass_material, "minimal");
        assert_eq!(legacy.dock.material, "bare");
        assert_eq!(legacy.media.material, "glass");

        let stored = serde_json::to_string(&legacy).unwrap();
        assert!(stored.contains(r#""glassMaterial":"minimal""#));
        assert!(!stored.contains(r#""material":"solid""#));
        assert!(!stored.contains(r#""material":"none""#));
    }

    #[test]
    fn bootstrap_script_resolves_minimal_and_bare_without_blur() {
        for (material, expected_bg, expected_blur) in [
            ("glass", "rgb(17 18 21 / ", "'16px'"),
            ("minimal", "'rgb(17 18 21 / 0.97)'", "'0px'"),
            ("bare", "'transparent'", "'0px'"),
        ] {
            let mut settings = AppearanceSettings {
                glass_material: material.into(),
                dock: ComponentAppearance {
                    material: material.into(),
                    ..Default::default()
                },
                ..Default::default()
            };
            settings.sanitize();
            let script = bootstrap_script_for(&settings);
            assert!(
                script.contains(expected_bg),
                "{material}: missing {expected_bg}"
            );
            assert!(
                script.contains(expected_blur),
                "{material}: missing {expected_blur}"
            );
        }
    }

    #[test]
    fn panel_presets_and_limits_are_sanitized() {
        let mut settings = AppearanceSettings::default();
        let patch: AppearancePatch = serde_json::from_value(serde_json::json!({
            "panelPreset": "glass-light",
            "panelOpacity": 62,
            "panelBlur": 24,
            "density": "compact"
        }))
        .unwrap();
        settings.apply_patch(patch).unwrap();
        assert_eq!(settings.panel_preset, "glass-light");
        assert_eq!(settings.panel_opacity, 62);
        assert_eq!(settings.panel_blur, 24);
        assert_eq!(settings.density, "compact");

        let script = bootstrap_script_for(&settings);
        assert!(script.contains("'glass-light'"));
        assert!(script.contains("--aevora-panel-width"));
        assert!(script.contains("--aevora-panel-duration"));
    }
}
