pub mod aevora_engine;
#[path = "aevora_engine/service.rs"]
pub mod aevora_engine_service;
pub mod cli;
pub mod loader;
pub mod manager;
mod permission_snapshot;
mod storage_limits;
pub mod permissions;
pub mod popups;
pub mod task_switcher;
pub mod toolbar;
pub mod wallpaper_manager;
pub mod webview;
pub mod weg;
pub mod window_manager;

use std::{
    path::{Path, PathBuf},
    sync::LazyLock,
};

use seelen_core::{
    Rect,
    handlers::SeelenEvent,
    resource::WidgetId,
    state::{
        Alignment, WidgetDebugInfo, WidgetInstanceMode, WidgetStatus, WidgetTriggerPayload,
        context_menu::ContextMenu, dialog::Dialog,
    },
    system_state::{AppBarEdge, MonitorId, WindowHandle, WindowIdentity, ZOrder},
};
use tauri::{Emitter, Manager};

use crate::{
    app::{emit_to_webviews, get_app_handle},
    error::{Result, ResultLogExt},
    platform::{cursor, shell},
    resources::RESOURCES,
    state::FULL_STATE,
    utils::{
        atomic_write_file, coalesced_worker::CoalescedWorker, constants::SEELEN_COMMON,
        lock_free::SyncHashMap,
    },
    widgets::{manager::WIDGET_MANAGER, webview::WidgetWebviewLabel},
};

static PENDING_TRIGGERS: LazyLock<SyncHashMap<WidgetWebviewLabel, WidgetTriggerPayload>> =
    LazyLock::new(SyncHashMap::new);

fn trigger_widget_inner(
    mut payload: WidgetTriggerPayload,
    owner_hwnd: Option<WindowHandle>,
) -> Result<()> {
    let state = FULL_STATE.load();
    if !state.is_widget_enabled(&payload.id) {
        return Err("Can't trigger a disabled widget".into());
    }

    let widget = RESOURCES
        .widgets
        .read_sync(&payload.id, |_, w| w.clone())
        .ok_or("Widget not found")?;

    let monitor_id = payload.monitor_id.as_ref().map(|id| id.to_string());
    let label = WidgetWebviewLabel::new(
        &payload.id,
        monitor_id.as_deref(),
        payload.instance_id.as_ref(),
    );

    validate_instance_args(
        &widget.instances,
        payload.monitor_id.as_ref(),
        payload.instance_id.as_ref(),
    )?;

    match &mut payload.desired_position {
        None => payload.desired_position = Some(cursor::position()?),
        // `i32::MIN` marks an axis as unset, so it falls back to the cursor position on
        // that axis while keeping the caller-provided value on the other.
        Some(pos) if pos.x == i32::MIN || pos.y == i32::MIN => {
            let cursor = cursor::position()?;
            if pos.x == i32::MIN {
                pos.x = cursor.x;
            }
            if pos.y == i32::MIN {
                pos.y = cursor.y;
            }
        }
        Some(_) => {}
    }

    // Lazy widgets can be triggered before the asynchronous reconcile pass
    // has created their static pod. Ensure the addressed pod exists before
    // enqueuing a trigger; an unavailable monitor must not leave a stale entry.
    let available = WIDGET_MANAGER
        .deployments
        .get(&payload.id, |deployment| {
            ensure_addressed_pod(
                || deployment.pods.contains_key(&label),
                || {
                    if let (WidgetInstanceMode::Multiple, Some(instance_id)) =
                        (&widget.instances, &payload.instance_id)
                    {
                        deployment.create_runtime_instance(instance_id, owner_hwnd);
                    } else {
                        deployment.reconcile();
                    }
                },
            )
        })
        .unwrap_or(false);
    if !available {
        return Err("Widget deployment or addressed instance is unavailable".into());
    }

    let should_start_webview = if WIDGET_MANAGER.is_ready(&label) {
        get_app_handle().emit_to(&label.raw, SeelenEvent::WidgetTriggered, &payload)?;
        false
    } else {
        // Re-check under the pending lock in case a flush raced us; emitting under the lock
        // is not allowed (it hops to the main thread and can stall holding the lock).
        let mut ready = false;
        PENDING_TRIGGERS.with_lock(|pending| {
            if WIDGET_MANAGER.is_ready(&label) {
                ready = true;
            } else {
                log::trace!("Trigger postponed, because widget instance is not ready: {label}");
                pending.insert(label.clone(), payload.clone());
            }
        });
        if ready {
            get_app_handle().emit_to(&label.raw, SeelenEvent::WidgetTriggered, &payload)?;
        }
        !ready
    };

    if should_start_webview
        && let Some(creation) = WIDGET_MANAGER
            .deployments
            .get(&label.widget_id, |c| c.start_webview(&label))
            .flatten()
    {
        creation.execute();
    }
    Ok(())
}

fn ensure_addressed_pod(exists: impl Fn() -> bool, create: impl FnOnce()) -> bool {
    if exists() {
        return true;
    }
    create();
    exists()
}

#[cfg(test)]
mod trigger_availability_tests {
    use super::*;
    use std::cell::Cell;

    #[test]
    fn already_registered_instance_needs_no_reconcile() {
        assert!(ensure_addressed_pod(|| true, || panic!("existing pod must not be recreated")));
    }

    #[test]
    fn lazy_first_trigger_creates_missing_static_pod_before_queueing() {
        let registered = Cell::new(false);
        assert!(ensure_addressed_pod(|| registered.get(), || registered.set(true)));
        assert!(registered.get());
    }

    #[test]
    fn unavailable_instance_is_rejected_instead_of_queueing() {
        assert!(!ensure_addressed_pod(|| false, || {}));
    }
}

/// Delivers the trigger postponed for a pod that became ready without reporting its status,
/// e.g. it reported `Ready` before its webview was attached.
fn flush_pending_trigger(label: &WidgetWebviewLabel) {
    let trigger = PENDING_TRIGGERS.with_lock(|pending| {
        WIDGET_MANAGER
            .is_ready(label)
            .then(|| pending.remove(label))
            .flatten()
    });
    if let Some(trigger) = trigger {
        log::info!("Emitting pending trigger for {label}");
        get_app_handle()
            .emit_to(&label.raw, SeelenEvent::WidgetTriggered, &trigger)
            .log_error();
    }
}

/// Ensures the ids needed to address a widget instance are present, according to its instance mode.
fn validate_instance_args(
    mode: &WidgetInstanceMode,
    monitor_id: Option<&MonitorId>,
    instance_id: Option<&uuid::Uuid>,
) -> Result<()> {
    match mode {
        WidgetInstanceMode::Single => {}
        WidgetInstanceMode::ReplicaByMonitor => {
            if monitor_id.is_none() {
                return Err("Monitor id is required for replica by monitor widgets".into());
            }
        }
        WidgetInstanceMode::Multiple => {
            if instance_id.is_none() {
                return Err("Instance id is required for multiple instance widgets".into());
            }
        }
    }
    Ok(())
}

/// Trigger a dialog from backend code (no owner webview; button events are emitted globally).
pub fn trigger_dialog_backend(dialog: Dialog) -> Result<()> {
    let mut payload = WidgetTriggerPayload::new("@seelen/dialog".into());
    payload.instance_id = Some(dialog.identifier);
    payload.align_x = Some(Alignment::Center);
    payload.align_y = Some(Alignment::Center);

    payload.add_custom_arg("dialog", serde_json::to_value(&dialog)?);

    trigger_widget_inner(payload, None)
}

pub fn show_settings() -> Result<()> {
    crate::tauri_handlers::Handlers::trigger_widget(WidgetTriggerPayload::new(
        "@seelen/settings".into(),
    ))
}

pub fn show_settings_at(route: &str) -> Result<()> {
    let mut payload = WidgetTriggerPayload::new("@seelen/settings".into());
    payload.add_custom_arg("route", route);
    crate::tauri_handlers::Handlers::trigger_widget(payload)
}

fn widget_data_dir(webview: &tauri::WebviewWindow) -> Result<PathBuf> {
    let label = WidgetWebviewLabel::try_from_raw(webview.label())?;
    let data_dir = SEELEN_COMMON.app_data_dir().join("data");

    let folder = label.widget_id.legacy_data_dir_component();
    let bundled = RESOURCES
        .widgets
        .read_sync(&label.widget_id, |_, widget| {
            widget.metadata.internal.bundled
        })
        .ok_or("Widget is no longer installed")?;
    // Preserve legacy folders for existing profiles, but an external widget
    // must not access a different installed widget's folder or the system namespace.
    if !bundled {
        if label.widget_id.uses_reserved_data_namespace() {
            return Err("Reserved widget data namespace".into());
        }
        let mut collision = false;
        RESOURCES.widgets.iter_sync(|other, _| {
            collision = label.widget_id.shares_legacy_data_folder(other);
            !collision
        });
        if collision {
            return Err("Ambiguous widget data directory".into());
        }
    }

    if !valid_data_component(&folder) {
        return Err("Invalid widget directory".into());
    }
    let path = data_dir.join(folder);
    std::fs::create_dir_all(&path)?;
    if !path.canonicalize()?.starts_with(SEELEN_COMMON.app_data_dir().canonicalize()?.join("data")) {
        return Err("Widget directory outside the active profile".into());
    }
    Ok(path)
}

static STATUS_SNAPSHOT_WORKER: CoalescedWorker = CoalescedWorker::new(
    "SLU - Widget status snapshot",
    publish_widget_statuses,
    || log::error!("Widget status snapshot worker panicked"),
);

pub fn notify_widget_statuses_change() {
    if let Err(error) = STATUS_SNAPSHOT_WORKER.request() {
        log::error!("Failed to schedule widget status snapshot: {error}");
    }
}

// This event is a replaceable snapshot, not a per-status transition stream.
fn publish_widget_statuses() {
    let mut result = Vec::new();
    WIDGET_MANAGER.deployments.for_each(|(_, deployment)| {
        deployment.pods.for_each(|(_, pod)| {
            result.push(WidgetDebugInfo {
                label: pod.label.raw.clone(),
                widget_id: pod.label.widget_id.to_string(),
                monitor_id: pod.label.monitor_id.as_ref().map(|m| m.to_string()),
                instance_id: pod.label.instance_id.map(|id| id.to_string()),
                status: *pod.status(),
                webview_window_id: pod
                    .hwnd()
                    .map(|h| crate::platform::window::Window::from(h).id()),
            });
        });
    });
    emit_to_webviews(SeelenEvent::WidgetDebugInfoChanged, result);
}

fn valid_data_component(name: &str) -> bool {
    let stem = name.split('.').next().unwrap_or("").trim_end().to_ascii_uppercase();
    !name.is_empty()
        && !name.ends_with([' ', '.'])
        && !name.contains([':', '\\', '/', '\0'])
        && !matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$")
        && !["COM", "LPT"].iter().any(|prefix| {
            stem.strip_prefix(prefix).is_some_and(|n| {
                n.chars().count() == 1 && "0123456789¹²³".contains(n)
            })
        })
}

#[test]
fn widget_files_reject_devices_and_streams() {
    for name in ["", "..", "f.txt:secret", "C:foo", "CON.json", "lpt1", "COM¹", "NUL .txt", "a.", "a "] {
        assert!(!valid_data_component(name), "{name}");
    }
    assert!(valid_data_component("待办.json"));
}

fn resolve_safe_path(base: &Path, filename: &str) -> Result<PathBuf> {
    let filename_path = PathBuf::from(filename);
    if !filename.split(['/', '\\']).all(valid_data_component) {
        return Err("Invalid widget data path".into());
    }

    let joined = base.join(filename_path);
    let base_canon = base.canonicalize()?;

    let target_canon = joined.canonicalize().or_else(|_| {
        // if file does not exist, canonicalize the parent
        let parent = joined.parent().ok_or("Invalid path")?;
        let parent_canon = parent.canonicalize()?;
        Result::Ok(parent_canon.join(joined.file_name().ok_or("Invalid filename")?))
    })?;

    if !target_canon.starts_with(&base_canon) {
        return Err("Path traversal attempt detected >:(".into());
    }

    Ok(target_canon)
}

impl crate::tauri_handlers::Handlers {
    pub fn set_current_widget_status(
        webview: tauri::WebviewWindow,
        status: WidgetStatus,
    ) -> Result<()> {
        let label = WidgetWebviewLabel::try_from_raw(webview.label())?;
        PENDING_TRIGGERS.with_lock(|pending| -> Result<()> {
            WIDGET_MANAGER.set_status(&label, status);

            if status == WidgetStatus::Ready
                && let Some(trigger) = pending.remove(&label)
            {
                log::info!("Emitting pending trigger for {label}");
                get_app_handle().emit_to(&label.raw, SeelenEvent::WidgetTriggered, &trigger)?;
            }
            Ok(())
        })
    }

    pub fn trigger_widget(payload: WidgetTriggerPayload) -> Result<()> {
        trigger_widget_inner(payload, None)
    }

    pub fn dismiss_widget(
        id: WidgetId,
        monitor_id: Option<MonitorId>,
        instance_id: Option<uuid::Uuid>,
    ) -> Result<()> {
        let instances = RESOURCES
            .widgets
            .read_sync(&id, |_, w| w.instances)
            .ok_or("Widget not found")?;
        validate_instance_args(&instances, monitor_id.as_ref(), instance_id.as_ref())?;

        let monitor_id = monitor_id.as_ref().map(|id| id.to_string());
        let label = WidgetWebviewLabel::new(&id, monitor_id.as_deref(), instance_id.as_ref());
        PENDING_TRIGGERS.with_lock(|pending| -> Result<()> {
            pending.remove(&label);
            if WIDGET_MANAGER.is_ready(&label) {
                get_app_handle().emit_to(&label.raw, SeelenEvent::WidgetDismissed, ())?;
            }
            Ok(())
        })
    }

    pub fn trigger_context_menu(
        webview: tauri::WebviewWindow,
        menu: ContextMenu,
        forward_to: Option<String>,
    ) -> Result<()> {
        let owner = WidgetWebviewLabel::try_from_raw(webview.label())?;
        let owner_hwnd = webview::native_window(&webview)?.handle();

        let mut payload = WidgetTriggerPayload::new("@seelen/context-menu".into());
        payload.instance_id = Some(menu.identifier);
        payload.align_x = menu.align_x;
        payload.align_y = menu.align_y;

        payload.add_custom_arg("menu", serde_json::to_value(menu)?);
        payload.add_custom_arg("owner", serde_json::to_value(&owner.raw)?);
        payload.add_custom_arg(
            "forwardTo",
            serde_json::to_value(forward_to.unwrap_or(owner.raw))?,
        );
        trigger_widget_inner(payload, Some(owner_hwnd))
    }

    /// Trigger a dialog from within a widget (the owner webview is used for event routing).
    pub fn trigger_dialog(webview: tauri::WebviewWindow, dialog: Dialog) -> Result<()> {
        let owner = WidgetWebviewLabel::try_from_raw(webview.label())?;
        let owner_hwnd = webview::native_window(&webview)?.handle();

        let mut payload = WidgetTriggerPayload::new("@seelen/dialog".into());
        payload.instance_id = Some(dialog.identifier);

        payload.add_custom_arg("dialog", serde_json::to_value(&dialog)?);
        payload.add_custom_arg("owner", serde_json::to_value(&owner.raw)?);

        trigger_widget_inner(payload, Some(owner_hwnd))
    }

    pub fn get_self_window_handle(webview: tauri::WebviewWindow) -> Result<WindowIdentity> {
        Ok(webview::native_window(&webview)?.id())
    }

    pub fn normalize_self_device_pixel_ratio(webview: tauri::WebviewWindow) -> Result<()> {
        webview::lock_rasterization_scale_to_one(&webview)
    }

    pub fn set_self_position(webview: tauri::WebviewWindow, rect: Rect) -> Result<()> {
        if let Ok(label) = WidgetWebviewLabel::try_from_raw(webview.label()) {
            let widget_id = label.widget_id.to_string();
            if crate::aevora_desktop::is_editable_widget(&widget_id) {
                // While the visual edit mode owns the geometry the widgets must not snap back,
                // except for the short grace window after an override was removed on purpose.
                if crate::aevora_desktop::edit_active() {
                    if !crate::aevora_desktop::self_position_allowed(&widget_id) {
                        return Ok(());
                    }
                } else if let Some(saved) = crate::aevora_desktop::override_rect(&widget_id) {
                    return webview::set_position(&webview, &saved);
                }
            }
        }
        webview::set_position(&webview, &rect)
    }

    pub fn set_self_z_order(webview: tauri::WebviewWindow, z_order: ZOrder) -> Result<()> {
        webview::native_window(&webview)?.set_z_order(z_order)
    }

    pub fn request_focus(webview: tauri::WebviewWindow) -> Result<()> {
        let window = webview::native_window(&webview)?;
        if !window.is_window() {
            return Ok(());
        }
        window.focus()?;
        Ok(())
    }

    pub fn show_start_menu() -> Result<()> {
        let guard = FULL_STATE.load();
        if guard.is_widget_enabled(&"@seelen/apps-menu".into()) {
            Self::trigger_widget(WidgetTriggerPayload::new("@seelen/apps-menu".into()))?;
            return Ok(());
        }
        shell::open_native_start_menu()
    }

    pub fn write_data_file(
        webview: tauri::WebviewWindow,
        filename: String,
        content: String,
    ) -> Result<()> {
        storage_limits::check_write_size(&content)?;
        let base_path = widget_data_dir(&webview)?;
        let path = resolve_safe_path(&base_path, &filename)?;
        atomic_write_file(&path, content.as_bytes())?;
        Ok(())
    }

    pub fn read_data_file(webview: tauri::WebviewWindow, filename: String) -> Result<String> {
        let base_path = widget_data_dir(&webview)?;
        let path = resolve_safe_path(&base_path, &filename)?;
        Ok(storage_limits::read_widget_data(std::fs::File::open(path)?)?)
    }

    pub fn read_data_file_if_exists(
        webview: tauri::WebviewWindow,
        filename: String,
    ) -> Result<Option<String>> {
        let path = resolve_safe_path(&widget_data_dir(&webview)?, &filename)?;
        match std::fs::File::open(path) {
            Ok(file) => Ok(Some(storage_limits::read_widget_data(file)?)),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(error) => Err(error.into()),
        }
    }

    pub fn debug_get_widgets_statuses() -> Vec<WidgetDebugInfo> {
        let mut result = Vec::new();
        WIDGET_MANAGER.deployments.for_each(|(_, deployment)| {
            deployment.pods.for_each(|(_, pod)| {
                result.push(WidgetDebugInfo {
                    label: pod.label.raw.clone(),
                    widget_id: pod.label.widget_id.to_string(),
                    monitor_id: pod.label.monitor_id.as_ref().map(|m| m.to_string()),
                    instance_id: pod.label.instance_id.map(|id| id.to_string()),
                    status: *pod.status(),
                    webview_window_id: pod
                        .hwnd()
                        .map(|h| crate::platform::window::Window::from(h).id()),
                });
            });
        });
        result
    }

    pub fn debug_open_dev_tools(label: String) -> Result<()> {
        let window = get_app_handle()
            .get_webview_window(&label)
            .ok_or("Widget window not found")?;
        window.open_devtools();
        Ok(())
    }

    pub fn register_app_bar(
        webview: tauri::WebviewWindow,
        rect: Rect,
        edge: AppBarEdge,
    ) -> Result<()> {
        let label = WidgetWebviewLabel::try_from_raw(webview.label())?;
        log::info!(target: &label.decoded, "Registering as Shell Bar");

        webview::register_app_bar(&webview, &rect, edge)
    }

    pub fn unregister_app_bar(webview: tauri::WebviewWindow) -> Result<()> {
        let label = WidgetWebviewLabel::try_from_raw(webview.label())?;
        log::info!(target: &label.decoded, "Unregistering as Shell Bar");

        webview::unregister_app_bar(&webview)
    }
}
