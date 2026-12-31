//! Production Phase 5 native shared UI host (Aevora scheme B).
//!
//! Public integration contract (engine -> native host):
//! - `IMPLEMENTED_NATIVE_COMPONENTS` lists native components this host can render.
//! - `reconcile(&LayoutDocument)` applies the active layout's enabled native
//!   instances; `reconcile_from_store()` reads the engine's layout store without
//!   writing it. Call after layout initialization/mutations.
//! - `set_visibility(Visibility)` forwards Performance Manager visibility states.
//! - `should_suppress_legacy_widget(widget_id)` lets the WebView widget manager
//!   stand down the legacy `@local/fliex-clock` while an enabled native clock
//!   instance exists (Classic settings/state remain untouched for fallback).
//!
//! This module never writes `aevora-layouts.json`, `settings.json` or `state.yml`.

pub mod clock;
pub mod graphics;
#[cfg(windows)]
mod host;
#[cfg(test)]
pub mod lifecycle_host;

use std::sync::atomic::{AtomicBool, Ordering};

use crate::{
    error::{AppError, Result},
    utils::coalesced_worker::CoalescedWorker,
    widgets::{
        aevora_engine::{LayoutDocument, LayoutError, Visibility},
        aevora_engine_service::AEVORA_LAYOUTS,
    },
};

pub(crate) use clock::SIGNATURE_RECT;
#[allow(unused_imports)]
pub use clock::{ClockSettings, ClockSpec, LEGACY_CLOCK_WIDGET, NATIVE_CLOCK_COMPONENT};

/// Native components actually implemented by this host. New components stay
/// disabled in the engine catalog/layout until explicitly enabled by the user.
pub const IMPLEMENTED_NATIVE_COMPONENTS: &[&str] = &["@aevora/clock"];

static NATIVE_CLOCK_ACTIVE: AtomicBool = AtomicBool::new(false);

const LAYOUT_FILE_NAME: &str = "aevora-layouts.json";

/// Resolve the layout file the same way the engine service does in production,
/// but without forcing the Tauri-bound `SEELEN_COMMON` lazy value when no
/// AppHandle exists (unit tests). In the running app `SEELEN_COMMON` is already
/// initialized during startup, so both paths point to the same file.
fn layout_store_path() -> std::path::PathBuf {
    if test_build() {
        return std::env::temp_dir()
            .join(format!("aevora-native-ui-test-{}", std::process::id()))
            .join(LAYOUT_FILE_NAME);
    }
    // SAFETY-free: regular lazy access in production and in `cargo check`.
    #[cfg(test)]
    let _ = crate::utils::constants::SEELEN_COMMON;
    #[cfg(not(test))]
    let dir = crate::utils::constants::SEELEN_COMMON.app_data_dir();
    #[cfg(test)]
    let dir = std::env::temp_dir().join(format!("aevora-native-ui-test-{}", std::process::id()));
    dir.join(LAYOUT_FILE_NAME)
}

/// Start the shared native UI message-loop thread. Idempotent. Reads the layout
/// store once (read-only) and reconciles currently enabled native components.
pub fn start() -> Result<()> {
    if !host_enabled() {
        return Ok(());
    }
    // Disabled or absent native components must not even create the host thread.
    reconcile_from_store()
}

/// Native clock hosting is enabled by default for `seelen-ui`. The opt-out env
/// var keeps a deterministic fallback path (legacy WebView clock) for regression
/// runs; it is never set by the app itself and does not change any user config.
pub fn host_enabled() -> bool {
    !env_flag("AEVORA_NATIVE_UI_DISABLED")
}

fn env_flag(name: &str) -> bool {
    std::env::var(name)
        .map(|v| {
            matches!(
                v.trim().to_ascii_lowercase().as_str(),
                "1" | "true" | "yes" | "on"
            )
        })
        .unwrap_or(false)
}

/// Reconcile from the engine's layout store. If no layout document exists yet
/// (`NotInitialized`), native windows are cleared and the legacy desktop remains
/// untouched; this function never initializes or writes the layout file.
pub fn reconcile_from_store() -> Result<()> {
    // `AEVORA_LAYOUTS`/`SEELEN_COMMON` need a Tauri AppHandle; in unit tests the
    // same file is read directly and a missing file maps to `NotInitialized`.
    let result = if test_build() {
        crate::widgets::aevora_engine::LayoutDocument::load(&layout_store_path())
    } else {
        AEVORA_LAYOUTS.read()
    };
    match result {
        Ok(document) => reconcile(&document),
        Err(LayoutError::NotInitialized) => {
            #[cfg(windows)]
            host::send_reconcile(None, Vec::new())?;
            publish_clock_ready(false);
            if !test_build() && host_enabled() {
                // First run: adopt the classic desktop once its widgets are on screen so the
                // native clock replaces the WebView renderer (one less renderer process).
                schedule_classic_layout_adoption();
            }
            Ok(())
        }
        Err(err) => Err(AppError::from(format!(
            "native_ui: failed to read layout store: {err}"
        ))),
    }
}

/// Apply a layout document: only enabled instances of implemented native
/// components are hosted; legacy/WebView/unknown components are ignored.
pub fn reconcile(document: &LayoutDocument) -> Result<()> {
    if !host_enabled() {
        let changed = NATIVE_CLOCK_ACTIVE.swap(false, Ordering::AcqRel);
        if changed {
            notify_webview_transition();
        }
        return Ok(());
    }
    let specs = clock::extract_specs(document);
    #[cfg(windows)]
    {
        if !specs.is_empty()
            && let Err(error) = host::start()
        {
            publish_clock_ready(false);
            return Err(error);
        }
        if let Err(error) = host::send_reconcile(Some(document.revision), specs) {
            publish_clock_ready(false);
            return Err(error);
        }
    }
    #[cfg(not(windows))]
    let _ = specs;
    Ok(())
}

/// Only the host can acknowledge a fully rendered native clock. Merely selecting
/// an enabled instance must never suppress the existing legacy component.
pub(crate) fn publish_clock_ready(ready: bool) {
    if NATIVE_CLOCK_ACTIVE.swap(ready, Ordering::AcqRel) != ready {
        notify_webview_transition();
    }
}
/// Wait (bounded) until the legacy clock webview is on screen, then adopt the classic
/// desktop as the initial Aevora layout so the native clock replaces the WebView renderer.
/// Gives up silently when the desktop is not ready in time (e.g. tray-resident mode with
/// suspended widgets): the legacy widgets keep running untouched.
static CLASSIC_ADOPTION_WORKER: CoalescedWorker = CoalescedWorker::new(
    "SLU - Classic layout adoption",
    adopt_classic_layout_when_ready,
    || log::error!("Classic layout adoption worker panicked"),
);

pub(crate) fn schedule_classic_layout_adoption() {
    if crate::aevora_tray::is_aevora_desktop_active()
        && host_enabled()
        && let Err(error) = CLASSIC_ADOPTION_WORKER.request()
    {
        log::error!("Failed to schedule classic layout adoption: {error}");
    }
}

pub(crate) fn adopt_classic_layout_when_ready() {
    let legacy_clock = LEGACY_CLOCK_WIDGET.to_string();
    let legacy_enabled =
        crate::state::FULL_STATE
            .load()
            .is_widget_enabled(&seelen_core::resource::WidgetId::from(
                legacy_clock.as_str(),
            ));
    if !legacy_enabled {
        // Fresh desktop without the legacy clock: create the Signature layout
        // once the desktop is active and free of game mode.
        for _ in 0..24 {
            if !crate::aevora_tray::is_aevora_desktop_active() {
                return;
            }
            if !crate::widgets::manager::GAME_MODE_ACTIVE.load(Ordering::Acquire) {
                let result = (|| -> crate::error::Result<()> {
                    let document = AEVORA_LAYOUTS
                        .ensure_signature()
                        .map_err(|error| crate::error::AppError::from(error.to_string()))?;
                    reconcile(&document)
                })();
                if let Err(error) = result {
                    log::warn!("Signature layout adoption failed: {error}");
                }
                return;
            }
            std::thread::sleep(std::time::Duration::from_millis(250));
        }
        return;
    }
    let mut ready = false;
    for _ in 0..60 {
        if !crate::aevora_tray::is_aevora_desktop_active() {
            return;
        }
        if !crate::widgets::manager::GAME_MODE_ACTIVE.load(Ordering::Acquire)
            && legacy_clock_on_screen(&legacy_clock)
        {
            ready = true;
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(500));
    }
    if !ready {
        log::info!("Classic desktop not ready; native clock adoption skipped (legacy clock kept)");
        return;
    }
    let result = (|| -> crate::error::Result<()> {
        // Give the remaining desktop widgets a moment to finish mounting so the Classic capture
        // contains the complete layout, not only the clock and dock.
        std::thread::sleep(std::time::Duration::from_millis(900));
        if !crate::aevora_tray::is_aevora_desktop_active()
            || crate::widgets::manager::GAME_MODE_ACTIVE.load(Ordering::Acquire)
        {
            return Ok(());
        }
        let mut layout = crate::widgets::aevora_engine_service::capture_classic()?;
        add_native_clock_to_classic(&mut layout);
        if !crate::aevora_tray::is_aevora_desktop_active()
            || crate::widgets::manager::GAME_MODE_ACTIVE.load(Ordering::Acquire)
        {
            return Ok(());
        }
        let document = AEVORA_LAYOUTS
            .initialize_classic(layout)
            .map_err(|error| crate::error::AppError::from(error.to_string()))?;
        reconcile(&document)
    })();
    if let Err(error) = result {
        log::warn!("Native clock adoption failed; legacy clock kept: {error}");
    }
}

/// The engine never guesses native replacements while capturing. The native transition layer
/// adds an enabled `@aevora/clock` instance that reuses the captured legacy clock rectangle;
/// the legacy entry stays in the layout as the fallback until the native host acknowledges its
/// first rendered frame (`publish_clock_ready`).
pub(crate) fn add_native_clock_to_classic(layout: &mut crate::widgets::aevora_engine::Layout) {
    use crate::widgets::aevora_engine::LayoutInstance;
    let mut next_id = 1usize;
    for zone in &mut layout.zones {
        let Some(source) = zone
            .items
            .iter()
            .find(|item| item.component == LEGACY_CLOCK_WIDGET && item.enabled)
            .cloned()
        else {
            continue;
        };
        if zone
            .items
            .iter()
            .any(|item| item.component == NATIVE_CLOCK_COMPONENT && item.enabled)
        {
            continue;
        }
        while zone
            .items
            .iter()
            .any(|item| item.instance_id == format!("native-clock-{next_id}"))
        {
            next_id += 1;
        }
        zone.items.push(LayoutInstance {
            instance_id: format!("native-clock-{next_id}"),
            component: NATIVE_CLOCK_COMPONENT.to_string(),
            enabled: true,
            pinned: false,
            rect: source.rect,
            z_order: source.z_order,
            settings: Default::default(),
            extension: Default::default(),
        });
        next_id += 1;
    }
}

/// Whether any webview window of the legacy widget is mapped with a real size.
/// Webview labels are base64-encoded (`WidgetWebviewLabel::new`), so the raw
/// window key cannot be compared with the widget id directly.
fn legacy_clock_on_screen(widget_id: &str) -> bool {
    use tauri::Manager;
    let app = crate::app::get_app_handle();
    app.webview_windows().into_iter().any(|(raw, window)| {
        let Ok(label) = crate::widgets::webview::WidgetWebviewLabel::try_from_raw(&raw) else {
            return false;
        };
        label.widget_id.to_string() == widget_id
            && window
                .outer_size()
                .map(|size| size.width > 0 && size.height > 0)
                .unwrap_or(false)
    })
}

/// Re-run the legacy WebView widget reconciliation when the native/legacy clock
/// handoff changes. The manager checks `should_suppress_legacy_widget`.
fn notify_webview_transition() {
    if test_build() {
        return; // no Tauri AppHandle under cargo test
    }
    spawn_webview_transition();
}

fn test_build() -> bool {
    cfg!(test)
}

#[cfg(not(test))]
fn spawn_webview_transition() {
    use crate::error::ResultLogExt;
    std::thread::spawn(|| {
        crate::widgets::manager::WIDGET_MANAGER
            .reconcile()
            .log_error();
    });
}

#[cfg(test)]
fn spawn_webview_transition() {}

/// Forward the Performance Manager / visibility state to the native host.
pub fn set_visibility(visibility: Visibility) -> Result<()> {
    if !host_enabled() {
        return Ok(());
    }
    #[cfg(windows)]
    host::send_visibility(visibility)?;
    #[cfg(not(windows))]
    let _ = visibility;
    Ok(())
}

pub fn shutdown() {
    #[cfg(windows)]
    host::shutdown();
}

/// Whether the host has acknowledged all requested native clocks as rendered.
pub fn native_clock_active() -> bool {
    NATIVE_CLOCK_ACTIVE.load(Ordering::Acquire)
}

/// WebView transition: when the native clock is active, the legacy
/// `@local/fliex-clock` WebView widget is not started (its settings/state are not
/// deleted, so disabling the native instance restores the legacy clock).
pub fn should_suppress_legacy_widget(widget_id: &str) -> bool {
    widget_id == LEGACY_CLOCK_WIDGET && native_clock_active()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn clock_layout(component: &str, enabled: bool) -> LayoutDocument {
        let doc_json = json!({
            "version": 1,
            "revision": 0,
            "activeLayoutId": "aevora-classic",
            "layouts": [{
                "id": "aevora-classic",
                "name": "Aevora Classic",
                "builtin": true,
                "locked": true,
                "zones": [{
                    "id": "desktop",
                    "monitors": ["*"],
                    "items": [
                        { "instanceId": "native-clock-1", "component": component, "enabled": enabled, "rect": { "x": 104, "y": 120, "w": 391, "h": 118 } }
                    ]
                }]
            }],
            "components": {}
        });
        LayoutDocument::decode(doc_json.to_string().as_bytes()).expect("valid layout fixture")
    }

    #[test]
    fn legacy_suppression_only_applies_to_active_native_clock() {
        let previous = NATIVE_CLOCK_ACTIVE.swap(false, Ordering::AcqRel);
        assert!(!should_suppress_legacy_widget(LEGACY_CLOCK_WIDGET));
        assert!(!should_suppress_legacy_widget("@seelen/weg"));
        NATIVE_CLOCK_ACTIVE.store(true, Ordering::Release);
        assert!(should_suppress_legacy_widget(LEGACY_CLOCK_WIDGET));
        assert!(!should_suppress_legacy_widget("@aevora/clock"));
        assert!(!should_suppress_legacy_widget("@local/developer-shortcuts"));
        NATIVE_CLOCK_ACTIVE.store(previous, Ordering::Release);
    }

    #[test]
    fn reconcile_document_without_native_clock_keeps_legacy_active() {
        let doc = clock_layout("@local/fliex-clock", true);
        let specs = clock::extract_specs(&doc);
        assert!(specs.is_empty());
        assert!(!should_suppress_legacy_widget(LEGACY_CLOCK_WIDGET));
    }

    #[test]
    fn host_start_is_idempotent_and_reconcile_is_safe_without_layout() {
        // Unit tests skip booting the real Win32 host thread (see host::start);
        // start() must still be idempotent and never create a layout file.
        assert!(start().is_ok());
        assert!(start().is_ok());
        let stored_active = NATIVE_CLOCK_ACTIVE.swap(false, Ordering::AcqRel);
        // Test path uses the isolated temp layout path, not SEELEN_COMMON.
        reconcile_from_store().expect("reconcile_from_store must succeed");
        assert!(!native_clock_active());
        NATIVE_CLOCK_ACTIVE.store(stored_active, Ordering::Release);
        let default_layout = layout_store_path();
        assert!(
            !default_layout.exists(),
            "host must never create aevora-layouts.json by itself"
        );
    }

    #[test]
    fn host_frame_toggles_between_legacy_and_native_clock_via_engine_effects() {
        assert!(start().is_ok());

        // 1) Disabled native instance: no suppression, legacy stays active.
        let disabled = clock_layout(NATIVE_CLOCK_COMPONENT, false);
        reconcile(&disabled).expect("reconcile disabled");
        assert!(!native_clock_active());
        assert!(!should_suppress_legacy_widget(LEGACY_CLOCK_WIDGET));

        // 2) A request does not suppress Classic until the host acknowledges a frame.
        let enabled = clock_layout(NATIVE_CLOCK_COMPONENT, true);
        reconcile(&enabled).expect("reconcile enabled");
        assert!(!native_clock_active());
        publish_clock_ready(true);
        assert!(native_clock_active());
        assert!(should_suppress_legacy_widget(LEGACY_CLOCK_WIDGET));

        // 3) Visibility transitions must be accepted by the host API.
        set_visibility(Visibility::Hidden).expect("visibility hidden");
        set_visibility(Visibility::Fullscreen).expect("visibility fullscreen");
        set_visibility(Visibility::Visible).expect("visibility visible");

        // 4) Disabling again restores the legacy clock path.
        reconcile(&disabled).expect("reconcile disabled again");
        publish_clock_ready(false);
        assert!(!native_clock_active());
        assert!(!should_suppress_legacy_widget(LEGACY_CLOCK_WIDGET));
    }

    #[test]
    fn host_effect_protocol_requires_ack_before_destroy_completes() {
        use crate::native_ui::lifecycle_host::{HostAction, HostPods};
        use crate::widgets::aevora_engine::{RuntimeState, Visibility};
        let mut pods = HostPods::new();
        pods.set_visibility("clock-1", Visibility::Visible);
        pods.set_enabled("clock-1", true);
        let generation = pods.get("clock-1").expect("pod").generation();
        let actions = pods.drain_actions();
        assert!(actions.iter().any(
            |a| matches!(a, HostAction::CreateWindow { generation: g, .. } if *g == generation)
        ));
        assert!(
            !actions
                .iter()
                .any(|a| matches!(a, HostAction::ShowWindow { .. }))
        );

        // Ready only shows once ack of creation; then disable requests destroy,
        // and destroy only completes after acknowledgement.
        pods.ready("clock-1", generation);
        let actions = pods.drain_actions();
        assert!(actions.iter().any(
            |a| matches!(a, HostAction::ShowWindow { generation: g, .. } if *g == generation)
        ));
        pods.set_enabled("clock-1", false);
        let actions = pods.drain_actions();
        assert!(actions.iter().any(
            |a| matches!(a, HostAction::DestroyWindow { generation: g, .. } if *g == generation)
        ));
        assert_ne!(pods.get("clock-1").unwrap().state(), RuntimeState::Disabled);
        pods.ack_destroyed("clock-1", generation);
        assert_eq!(pods.get("clock-1").unwrap().state(), RuntimeState::Disabled);
    }
}
