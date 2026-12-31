//! Production integration for the Aevora layout engine.
//! Added by Fliex's Aevora project, 2026-12-21.
//! SPDX-License-Identifier: AGPL-3.0-or-later

use std::{path::PathBuf, sync::LazyLock};

use crate::utils::{atomic_write_file, constants::SEELEN_COMMON, lock_free::TracedMutex};
use crate::widgets::aevora_engine::{
    CLASSIC_ID, Grid, LAYOUT_VERSION, Layout, LayoutDocument, LayoutError, LayoutInstance,
    LayoutOperation, Zone,
};

/// The native engine has its own versioned file. This service never rewrites
/// the upstream settings.json or the legacy widgets' stored state.
pub static AEVORA_LAYOUTS: LazyLock<LayoutService> =
    LazyLock::new(|| LayoutService::new(SEELEN_COMMON.app_data_dir().join("aevora-layouts.json")));

pub struct LayoutService {
    path: PathBuf,
    /// One writer per process, with optimistic revision checking for callers.
    /// Lock order: this data lock is held only for local layout I/O and never
    /// across GUI/window operations or .await.
    loaded: TracedMutex<Option<LayoutDocument>>,
}

pub(crate) fn signature_document() -> LayoutDocument {
    let clock = LayoutInstance {
        instance_id: "signature-clock".into(),
        component: crate::native_ui::NATIVE_CLOCK_COMPONENT.into(),
        enabled: true,
        pinned: false,
        rect: crate::native_ui::SIGNATURE_RECT,
        z_order: 0,
        settings: [
            ("dateLanguage".into(), serde_json::json!("en-GB")),
            ("dateFormat".into(), serde_json::json!("EEEE, d MMMM yyyy")),
        ]
        .into_iter()
        .collect(),
        extension: Default::default(),
    };
    let desktop = Zone {
        id: "desktop".into(),
        monitors: vec!["*".into()],
        grid: Grid::default(),
        items: vec![clock],
        extension: Default::default(),
    };
    let classic = Layout {
        id: CLASSIC_ID.into(),
        name: "Aevora Classic".into(),
        builtin: true,
        locked: true,
        zones: vec![Zone {
            items: Vec::new(),
            ..desktop.clone()
        }],
        extension: Default::default(),
    };
    let signature = Layout {
        id: "aevora-signature".into(),
        name: "Aevora Signature".into(),
        builtin: false,
        locked: false,
        zones: vec![desktop],
        extension: Default::default(),
    };
    LayoutDocument {
        version: LAYOUT_VERSION,
        revision: 0,
        active_layout_id: "aevora-signature".into(),
        layouts: vec![classic, signature],
        components: Default::default(),
        extension: Default::default(),
    }
}

impl LayoutService {
    pub fn new(path: PathBuf) -> Self {
        Self {
            path,
            loaded: TracedMutex::new(None),
        }
    }

    pub(crate) fn restore_desktop(&self, mut next: LayoutDocument) -> crate::error::Result<()> {
        {
            let mut state = self.loaded.lock();
            if state.is_none() {
                match LayoutDocument::load(&self.path) {
                    Ok(document) => *state = Some(document),
                    Err(LayoutError::NotInitialized) => (),
                    Err(e) => return Err(e.to_string().into()),
                }
            }
            let revision = state.as_ref().map_or(0, |doc| doc.revision);
            next.revision = revision.checked_add(1).ok_or("Layout revision limit")?;
            let bytes = next.encode().map_err(|e| e.to_string())?;
            atomic_write_file(&self.path, &bytes)?;
            *state = Some(next.clone());
        }
        reconcile_host(&next);
        Ok(())
    }

    pub fn read(&self) -> Result<LayoutDocument, LayoutError> {
        let mut state = self.loaded.lock();
        if state.is_none() {
            *state = Some(LayoutDocument::load(&self.path)?);
        }
        state.as_ref().cloned().ok_or(LayoutError::NotInitialized)
    }

    /// First-run Aevora Signature layout: classic clock at top-left, with a
    /// read-only Classic record kept for the existing restoration contract.
    /// An existing layout document always wins and is never overwritten.
    pub fn ensure_signature(&self) -> Result<LayoutDocument, LayoutError> {
        let document = {
            let mut state = self.loaded.lock();
            if let Some(existing) = state.as_ref() {
                existing.clone()
            } else {
                let document = match LayoutDocument::load(&self.path) {
                    Ok(existing) => existing,
                    Err(LayoutError::NotInitialized) => {
                        let document = signature_document();
                        let content = document.encode()?;
                        atomic_write_file(&self.path, &content)
                            .map_err(|e| LayoutError::Io(e.to_string()))?;
                        document
                    }
                    Err(error) => return Err(error),
                };
                *state = Some(document.clone());
                document
            }
        };
        reconcile_host(&document);
        Ok(document)
    }

    /// One explicit capture using measured/actual Classic layout from the
    /// legacy adapter, not a hardcoded template. A preexisting document wins.
    pub fn initialize_classic(&self, classic: Layout) -> Result<LayoutDocument, LayoutError> {
        let document = {
            let mut state = self.loaded.lock();
            if let Some(existing) = state.as_ref() {
                existing.clone()
            } else {
                let document = match LayoutDocument::load(&self.path) {
                    Ok(existing) => existing,
                    Err(LayoutError::NotInitialized) => {
                        let document = LayoutDocument::from_classic(classic)?;
                        let content = document.encode()?;
                        atomic_write_file(&self.path, &content)
                            .map_err(|e| LayoutError::Io(e.to_string()))?;
                        document
                    }
                    Err(error) => return Err(error), // Never replace a corrupt or newer file.
                };
                *state = Some(document.clone());
                document
            }
        };
        reconcile_host(&document);
        Ok(document)
    }

    /// Persist explicit mutations before returning the desired state to the
    /// native host. The host applies visibility/lifecycle after the lock is
    /// released and must reconcile/recover if a component cannot start.
    pub fn apply(
        &self,
        expected_revision: u64,
        operation: LayoutOperation,
        implemented_native: &[&str],
    ) -> Result<LayoutDocument, LayoutError> {
        let document = {
            let mut state = self.loaded.lock();
            if state.is_none() {
                *state = Some(LayoutDocument::load(&self.path)?);
            }
            let document = state.as_mut().ok_or(LayoutError::NotInitialized)?;
            if document.revision != expected_revision {
                return Err(LayoutError::StaleRevision {
                    expected: expected_revision,
                    actual: document.revision,
                });
            }
            document.transaction(
                &self.path,
                |candidate| operation.apply(candidate, implemented_native),
                |path, bytes| {
                    atomic_write_file(path, bytes).map_err(|e| LayoutError::Io(e.to_string()))
                },
            )?;
            document.clone()
        };
        reconcile_host(&document);
        Ok(document)
    }
}

// The layout lock has been released before the host queues work or starts its
// GUI thread. The host checks revision ordering before applying requests.
fn reconcile_host(document: &LayoutDocument) {
    #[cfg(not(test))]
    {
        use crate::error::ResultLogExt;
        crate::native_ui::reconcile(document).log_error();
    }
    #[cfg(test)]
    let _ = document;
}
fn settings_only(webview: &tauri::WebviewWindow) -> crate::error::Result<()> {
    let label = crate::widgets::webview::WidgetWebviewLabel::try_from_raw(webview.label())?;
    if label.widget_id.to_string() != "@seelen/settings" {
        return Err("Native layouts may only be edited by Aevora Settings".into());
    }
    Ok(())
}

fn public_state(document: Option<LayoutDocument>) -> crate::error::Result<String> {
    use crate::widgets::aevora_engine::{component_catalog, native_component_available};
    let implemented = if crate::native_ui::host_enabled() {
        crate::native_ui::IMPLEMENTED_NATIVE_COMPONENTS
    } else {
        &[]
    };
    let catalog: Vec<_> = component_catalog()
        .iter()
        .map(|definition| {
            serde_json::json!({
                "id": definition.id,
                "label": definition.label,
                "kind": format!("{:?}", definition.kind).to_lowercase(),
                "display": format!("{:?}", definition.display).to_lowercase(),
                "legacyManaged": definition.legacy_managed,
                "available": native_component_available(definition.id, implemented),
            })
        })
        .collect();
    Ok(serde_json::to_string(&serde_json::json!({
        "document": document,
        "catalog": catalog,
        "nativeClockReady": crate::native_ui::native_clock_active(),
    }))?)
}

/// Capture actual legacy window geometry. Legacy widget settings and content
/// remain in their existing files and are never rewritten by this controller.
/// Window rectangles are container bounds, which may differ from CSS content.
pub(crate) fn capture_classic() -> crate::error::Result<Layout> {
    use crate::widgets::aevora_engine::{
        DisplayMode, Grid, LayoutInstance, LayoutRect, Zone, component_definition,
    };
    use crate::widgets::webview::WidgetWebviewLabel;
    use tauri::Manager;
    let app = crate::app::get_app_handle();
    let state = crate::state::FULL_STATE.load();
    let mut zones = std::collections::BTreeMap::<String, Zone>::new();
    let mut captured_clock = false;
    for (raw_label, window) in app.webview_windows() {
        let Ok(label) = WidgetWebviewLabel::try_from_raw(&raw_label) else {
            continue;
        };
        let component = label.widget_id.to_string();
        let Some(definition) = component_definition(&component) else {
            continue;
        };
        if !definition.legacy_managed
            || !matches!(definition.display, DisplayMode::Desktop | DisplayMode::Dock)
            || !state.is_widget_enabled(&label.widget_id)
        {
            continue;
        }
        let Ok(position) = window.outer_position() else {
            continue;
        };
        let Ok(size) = window.outer_size() else {
            continue;
        };
        let Ok(scale) = window.scale_factor() else {
            continue;
        };
        if !scale.is_finite() || scale <= 0.0 || size.width == 0 || size.height == 0 {
            continue;
        }
        let rect = LayoutRect {
            x: (f64::from(position.x) / scale).round() as i32,
            y: (f64::from(position.y) / scale).round() as i32,
            w: (f64::from(size.width) / scale).round() as i32,
            h: (f64::from(size.height) / scale).round() as i32,
        };
        let monitor = label
            .monitor_id
            .as_ref()
            .map(ToString::to_string)
            .unwrap_or_else(|| "*".into());
        let zone = zones.entry(monitor.clone()).or_insert_with(|| Zone {
            id: format!("desktop-{}", monitor),
            monitors: vec![monitor],
            grid: Grid::default(),
            items: Vec::new(),
            extension: Default::default(),
        });
        let mut extension = serde_json::Map::new();
        extension.insert("legacyContainerGeometry".into(), serde_json::json!(true));
        extension.insert(
            "physicalBounds".into(),
            serde_json::json!({
                "x": position.x, "y": position.y, "w": size.width, "h": size.height, "scale": scale,
            }),
        );
        captured_clock |= component == crate::native_ui::LEGACY_CLOCK_WIDGET;
        zone.items.push(LayoutInstance {
            instance_id: raw_label,
            component,
            enabled: true,
            pinned: true,
            rect,
            z_order: 0,
            settings: Default::default(),
            extension,
        });
    }
    if zones.is_empty()
        || (state.is_widget_enabled(&crate::native_ui::LEGACY_CLOCK_WIDGET.into())
            && !captured_clock)
    {
        return Err(
            "Classic widgets are still loading. Capture again after the desktop is visible.".into(),
        );
    }
    Ok(Layout {
        id: "aevora-classic".into(),
        name: "Aevora Classic".into(),
        builtin: true,
        locked: true,
        zones: zones.into_values().collect(),
        extension: Default::default(),
    })
}

impl crate::tauri_handlers::Handlers {
    pub fn aevora_layout_state(webview: tauri::WebviewWindow) -> crate::error::Result<String> {
        settings_only(&webview)?;
        let document = match AEVORA_LAYOUTS.read() {
            Ok(document) => Some(document),
            Err(LayoutError::NotInitialized) => None,
            Err(error) => return Err(error.to_string().into()),
        };
        public_state(document)
    }

    pub fn aevora_layout_capture(webview: tauri::WebviewWindow) -> crate::error::Result<String> {
        settings_only(&webview)?;
        // An existing capture is immutable and returned directly. Never
        // overwrite it or force a widget to start merely for inspection.
        let document = match AEVORA_LAYOUTS.read() {
            Ok(document) => document,
            Err(LayoutError::NotInitialized) => AEVORA_LAYOUTS
                .initialize_classic(capture_classic()?)
                .map_err(|error| crate::error::AppError::from(error.to_string()))?,
            Err(error) => return Err(error.to_string().into()),
        };
        public_state(Some(document))
    }

    pub fn aevora_layout_apply(
        webview: tauri::WebviewWindow,
        expected_revision: u64,
        operation: String,
    ) -> crate::error::Result<String> {
        settings_only(&webview)?;
        if operation.len() > 4 * 1024 * 1024 {
            return Err("Layout operation too large".into());
        }
        let operation: LayoutOperation = serde_json::from_str(&operation)?;
        let implemented = if crate::native_ui::host_enabled() {
            crate::native_ui::IMPLEMENTED_NATIVE_COMPONENTS
        } else {
            &[]
        };
        let document = AEVORA_LAYOUTS
            .apply(expected_revision, operation, implemented)
            .map_err(|error| crate::error::AppError::from(error.to_string()))?;
        public_state(Some(document))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::widgets::aevora_engine::{Grid, Zone};

    #[test]
    fn signature_layout_is_created_once_and_never_overwritten() {
        let dir =
            std::env::temp_dir().join(format!("aevora-signature-test-{}", std::process::id()));
        let path = dir.join("layout.json");
        let store = LayoutService::new(path.clone());
        let first = store.ensure_signature().unwrap();
        assert_eq!(first.active_layout_id, "aevora-signature");
        let signature = first
            .layouts
            .iter()
            .find(|layout| layout.id == "aevora-signature")
            .unwrap();
        let items = signature
            .zones
            .iter()
            .flat_map(|zone| &zone.items)
            .collect::<Vec<_>>();
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].component, "@aevora/clock");
        assert!(items[0].enabled);
        assert_eq!(items[0].rect, crate::native_ui::SIGNATURE_RECT);
        assert_eq!(items[0].settings["dateLanguage"], "en-GB");
        assert_eq!(items[0].settings["dateFormat"], "EEEE, d MMMM yyyy");
        assert_eq!(store.ensure_signature().unwrap(), first);
        assert_eq!(LayoutService::new(path).read().unwrap(), first);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn persistence_uses_actual_atomic_writer_and_rejects_stale_revision() {
        let path = std::env::temp_dir()
            .join(format!("aevora-layout-service-test-{}", std::process::id()))
            .join("layout.json");
        let store = LayoutService::new(path.clone());
        let layout = Layout {
            id: "captured".into(),
            name: "Actual capture fixture".into(),
            builtin: false,
            locked: false,
            zones: vec![Zone {
                id: "desktop".into(),
                monitors: vec!["test-monitor".into()],
                grid: Grid::default(),
                items: vec![],
                extension: Default::default(),
            }],
            extension: Default::default(),
        };
        assert!(matches!(store.read(), Err(LayoutError::NotInitialized)));
        let captured = store.initialize_classic(layout.clone()).unwrap();
        assert_eq!(captured.revision, 0);
        let next = store
            .apply(
                0,
                LayoutOperation::CloneLayout {
                    source: "aevora-classic".into(),
                    id: "test-personal".into(),
                    name: "Personal".into(),
                },
                &[],
            )
            .unwrap();
        assert_eq!(next.revision, 1);
        assert!(matches!(
            store.apply(0, LayoutOperation::RestoreClassic, &[]),
            Err(LayoutError::StaleRevision { .. })
        ));
        assert_eq!(LayoutService::new(path.clone()).read().unwrap(), next);
        assert_eq!(store.initialize_classic(layout).unwrap(), next);
        std::fs::remove_file(&path).unwrap();
        std::fs::remove_dir(path.parent().unwrap()).unwrap();
    }
}
