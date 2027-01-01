//! Aevora desktop shell interactions:
//! - Explorer owns all ordinary desktop input; only the edit overlay has a layout menu;
//! - visual desktop edit mode (drag / resize / grid snap / edge alignment / undo / redo /
//!   reset / hide, persisted in `aevora-desktop-edit.json`).
//!
//! The edit overlay is a single native layered window drawn with Direct2D while the mode is
//! active; no WebView or background work is kept around after leaving the mode.

use std::{
    cell::RefCell,
    collections::{BTreeMap, HashMap},
    path::PathBuf,
    sync::{
        LazyLock,
        atomic::{AtomicBool, AtomicIsize, Ordering},
    },
    time::{Duration, Instant},
};

use seelen_core::{rect::Rect, resource::WidgetId, state::WidgetPreset};
use serde::{Deserialize, Serialize};
use tauri::Manager;
use windows::{
    Win32::{
        Foundation::*,
        Graphics::Direct2D::Common::*,
        Graphics::Direct2D::*,
        Graphics::DirectWrite::*,
        Graphics::Dxgi::Common::*,
        Graphics::Gdi::*,
        System::LibraryLoader::GetModuleHandleW,
        UI::Input::KeyboardAndMouse::{GetAsyncKeyState, ReleaseCapture, SetCapture},
        UI::WindowsAndMessaging::*,
    },
    core::*,
};

use crate::{
    error::ResultLogExt,
    native_ui::graphics::{self, Graphics},
    platform::window::Window,
    resources::RESOURCES,
    state::{FULL_STATE, StateManager},
    utils::{atomic_write_file, constants::SEELEN_COMMON, lock_free::TracedMutex},
    widgets::webview::WidgetWebviewLabel,
};

const EDIT_TIMER_ID: usize = 0x61;
const EDIT_WINDOW_CLASS: &str = "AevoraDesktopEditOverlay";
const GRID: i32 = 8;
const SNAP_DISTANCE: i32 = 8;
const MIN_WIDTH: i32 = 120;
const MIN_HEIGHT: i32 = 60;
const HANDLE_HALF: i32 = 5;
const HANDLE_GRAB: i32 = 8;

static EDIT_RUNNING: AtomicBool = AtomicBool::new(false);
static EDIT_HWND: AtomicIsize = AtomicIsize::new(0);

static STORE: LazyLock<TracedMutex<EditStore>> =
    LazyLock::new(|| TracedMutex::new(EditStore::load()));
/// Short grace window during which desktop widgets may position themselves again after
/// their override was removed (undo / restore default layout) while the edit mode is open.
static SELF_POSITION_GRACE: LazyLock<TracedMutex<HashMap<String, Instant>>> =
    LazyLock::new(|| TracedMutex::new(HashMap::new()));

thread_local! {
    static EDIT: RefCell<Option<EditRuntime>> = const { RefCell::new(None) };
}

fn zh() -> bool {
    FULL_STATE.load().locale().starts_with("zh")
}

fn label(zh_text: &'static str, en_text: &'static str) -> &'static str {
    if zh() { zh_text } else { en_text }
}

fn wide(value: &str) -> Vec<u16> {
    value.encode_utf16().chain(std::iter::once(0)).collect()
}

// =============================================================================
// Persistent layout overrides

#[derive(Serialize, Deserialize, Clone)]
struct EditStore {
    #[serde(default = "default_version")]
    version: u32,
    #[serde(default)]
    overrides: BTreeMap<String, Rect>,
    /// Default geometry captured the first time a widget was customized, used to restore it
    /// without reloading the WebView (which could compute a slightly different default).
    #[serde(default)]
    defaults: BTreeMap<String, Rect>,
}

fn default_version() -> u32 {
    1
}

impl Default for EditStore {
    fn default() -> Self {
        Self {
            version: 1,
            overrides: BTreeMap::new(),
            defaults: BTreeMap::new(),
        }
    }
}

impl EditStore {
    fn path() -> PathBuf {
        SEELEN_COMMON
            .app_data_dir()
            .join("aevora-desktop-edit.json")
    }

    fn load() -> Self {
        let mut store: Self = std::fs::read(Self::path())
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();
        if store.version == 0 {
            store.version = 1;
        }
        store
    }

    fn save(&self) {
        let Ok(bytes) = serde_json::to_vec_pretty(self) else {
            return;
        };
        let path = Self::path();
        if let Some(parent) = path.parent() {
            let _ = std::fs::create_dir_all(parent);
        }
        if let Err(err) = atomic_write_file(&path, &bytes) {
            log::warn!("aevora_desktop: failed to save layout overrides: {err}");
        }
    }
}

fn persist_store() {
    STORE.lock().save();
}

// =============================================================================
// Public API used by the widget lifecycle

/// Restore saved widget bounds before the first widget is attached.
pub(crate) fn load_layout() {
    LazyLock::force(&STORE);
}

/// Whether the visual desktop edit mode is currently active.
pub fn edit_active() -> bool {
    EDIT_HWND.load(Ordering::Acquire) != 0
}

/// Stable geometry key for the per-desktop edit overrides. Single-instance widgets
/// keep their historical widget-id key; multi-instance widgets include the instance
/// id so independent Workspace instances no longer share one saved rectangle.
fn geometry_key(label: &WidgetWebviewLabel) -> String {
    let widget = label.widget_id.to_string();
    match (&label.instance_id, &label.monitor_id) {
        (Some(instance_id), _) => format!("{widget}#instance:{instance_id}"),
        (None, Some(monitor_id)) => format!("{widget}#monitor:{monitor_id}"),
        (None, None) => widget,
    }
}

/// Saved geometry override (physical pixels) for a desktop widget window, if the
/// user resized/moved it. Legacy widget-id entries remain readable.
pub fn override_rect(label: &WidgetWebviewLabel) -> Option<Rect> {
    let key = geometry_key(label);
    let widget = label.widget_id.to_string();
    let store = STORE.lock();
    store.overrides.get(&key).cloned().or_else(|| {
        if key == widget {
            None
        } else {
            store.overrides.get(&widget).cloned()
        }
    })
}

/// Whether the widget is a real Desktop-preset component that the edit mode can arrange.
pub fn is_editable_widget(widget_id: &str) -> bool {
    let id = WidgetId::from(widget_id);
    RESOURCES
        .widgets
        .read_sync(&id, |_, widget| widget.preset == WidgetPreset::Desktop)
        .unwrap_or(false)
}

/// Allow a widget to reposition itself for a short window (used when its override is removed
/// while the edit mode is still open, so the widget can restore its own default geometry).
pub fn allow_self_position_for(widget_id: &str, duration: Duration) {
    SELF_POSITION_GRACE
        .lock()
        .insert(widget_id.to_string(), Instant::now() + duration);
}

/// Whether the widget may use its requested self position right now during edit mode.
pub fn self_position_allowed(widget_id: &str) -> bool {
    let mut grace = SELF_POSITION_GRACE.lock();
    match grace.get(widget_id).copied() {
        Some(until) if Instant::now() < until => true,
        Some(_) => {
            grace.remove(widget_id);
            false
        }
        None => false,
    }
}

fn is_editable_label(raw_label: &str) -> Option<WidgetWebviewLabel> {
    let parsed = WidgetWebviewLabel::try_from_raw(raw_label).ok()?;
    is_editable_widget(&parsed.widget_id.to_string()).then_some(parsed)
}

/// Screen pixels, captured only while the settings page requests a preview.
/// Do not serialize widget content or initialize the layout editor on reads.
pub(crate) fn preview_bounds() -> Vec<serde_json::Value> {
    crate::widgets::loader::native_widget_windows()
        .into_iter()
        .filter_map(|(label, handle)| {
            if !is_editable_widget(&label.widget_id.to_string()) {
                return None;
            }
            let window = Window::from(handle);
            if !window.is_visible() {
                return None;
            }
            let rect = window.outer_rect().ok()?;
            Some(serde_json::json!({
                "widget": label.widget_id.to_string(),
                "x": rect.left, "y": rect.top,
                "width": rect.right - rect.left, "height": rect.bottom - rect.top
            }))
        })
        .collect()
}

fn snapshot_widgets_v1(
    value: &serde_json::Value,
    editable: impl Fn(&str) -> bool,
) -> crate::error::Result<HashMap<WidgetId, seelen_core::state::by_widget::GenericWidgetSettings>> {
    let raw_widgets = value
        .get("widgets")
        .and_then(serde_json::Value::as_object)
        .ok_or("Invalid desktop snapshot widgets")?;
    let mut widgets = HashMap::new();
    for (id, widget) in raw_widgets {
        if editable(id) {
            widgets.insert(
                WidgetId::from(id.clone()),
                serde_json::from_value(widget.clone())?,
            );
        }
    }
    Ok(widgets)
}

const SNAPSHOT_VERSION: u32 = 2;

/// Saved desktop layout only. Dock pins/settings, toolbar plugins and other
/// user data are intentionally excluded so layout restore/undo never resets them.
#[derive(Serialize, Deserialize, Clone)]
struct DesktopSnapshot {
    version: u32,
    widgets: HashMap<WidgetId, seelen_core::state::by_widget::GenericWidgetSettings>,
    geometry: EditStore,
    native: crate::widgets::aevora_engine::LayoutDocument,
}

impl DesktopSnapshot {
    fn capture() -> crate::error::Result<Self> {
        use crate::widgets::{aevora_engine::LayoutError, aevora_engine_service::*};
        let native = match AEVORA_LAYOUTS.read() {
            Ok(document) => document,
            Err(LayoutError::NotInitialized) => signature_document(),
            Err(err) => return Err(err.to_string().into()),
        };
        let widgets = FULL_STATE
            .load()
            .settings
            .by_widget
            .others
            .iter()
            .filter(|(id, _)| is_editable_widget(id.as_str()))
            .map(|(id, widget)| (id.clone(), widget.clone()))
            .collect();
        Ok(Self {
            version: SNAPSHOT_VERSION,
            widgets,
            geometry: STORE.lock().clone(),
            native,
        })
    }

    fn save(&self, name: &str) -> crate::error::Result<()> {
        atomic_write_file(
            &SEELEN_COMMON.app_data_dir().join(name),
            &serde_json::to_vec(self)?,
        )
    }

    /// Version 1 snapshots also stored Dock/toolbar data. Read only editable
    /// desktop widgets from them; never re-apply the unrelated fields.
    fn load(path: &std::path::Path) -> crate::error::Result<Self> {
        let value: serde_json::Value = serde_json::from_slice(&std::fs::read(path)?)?;
        let version = value
            .get("version")
            .and_then(serde_json::Value::as_u64)
            .unwrap_or(0);
        if version == u64::from(SNAPSHOT_VERSION) {
            return Ok(serde_json::from_value(value)?);
        }
        if version != 1 {
            return Err("Unsupported desktop snapshot".into());
        }
        let widgets = snapshot_widgets_v1(&value, is_editable_widget)?;
        Ok(Self {
            version: SNAPSHOT_VERSION,
            widgets,
            geometry: serde_json::from_value(
                value
                    .get("geometry")
                    .cloned()
                    .ok_or("Missing snapshot geometry")?,
            )?,
            native: serde_json::from_value(
                value
                    .get("native")
                    .cloned()
                    .ok_or("Missing snapshot native layout")?,
            )?,
        })
    }
}

impl crate::tauri_handlers::Handlers {
    /// Only a bundled instance can reorder its own existing items.
    pub fn aevora_workspace_move(
        webview: tauri::WebviewWindow,
        source: String,
        destination: String,
    ) -> crate::error::Result<()> {
        let label = WidgetWebviewLabel::try_from_raw(webview.label())?;
        if label.widget_id.to_string() != crate::desktop_template::WORKSPACE {
            return Err("Workspace window required".into());
        }
        let instance = label.instance_id.ok_or("Missing workspace instance")?;
        StateManager::update_settings(|state| {
            let config = state
                .settings
                .by_widget
                .others
                .get_mut(&label.widget_id)
                .and_then(|widget| widget.instances.as_mut())
                .and_then(|instances| instances.get_mut(&instance))
                .ok_or("Workspace was removed")?;
            let entries = config
                .get_mut("entries")
                .and_then(|v| v.0.as_array_mut())
                .ok_or("Missing workspace entries")?;
            let index = |id: &str| {
                entries
                    .iter()
                    .position(|v| v["id"].as_str() == Some(id))
                    .ok_or("Entry was removed")
            };
            let from = index(&source)?;
            let to = index(&destination)?;
            if from == to {
                return Ok(false);
            }
            let entry = entries.remove(from);
            entries.insert(to, entry);
            Ok(true)
        })?;
        crate::backups::application::on_settings_saved();
        Ok(())
    }

    pub fn aevora_desktop_template(
        webview: tauri::WebviewWindow,
        action: String,
    ) -> crate::error::Result<String> {
        use crate::widgets::aevora_engine_service::{AEVORA_LAYOUTS, signature_document};
        static GATE: std::sync::Mutex<()> = std::sync::Mutex::new(());
        let _guard = GATE.lock().unwrap_or_else(|err| err.into_inner());
        let label = WidgetWebviewLabel::try_from_raw(webview.label())?;
        if label.widget_id.to_string() != "@seelen/settings" || edit_active() {
            return Err("Exit desktop editing and use Aevora Settings".into());
        }
        let saved = SEELEN_COMMON.app_data_dir().join("desktop-user-v1.json");
        let undo = SEELEN_COMMON.app_data_dir().join("desktop-undo-v1.json");
        let status =
            || serde_json::json!({"saved":saved.is_file(),"undo":undo.is_file()}).to_string();
        if action == "status" {
            return Ok(status());
        }
        let before = DesktopSnapshot::capture()?;
        let mut next = before.clone();
        match action.as_str() {
            "status" => return Ok(status()),
            "save" => {
                next.save("desktop-user-v1.json")?;
                return Ok(status());
            }
            "restore" | "undo" => {
                let path = if action == "restore" { &saved } else { &undo };
                next = DesktopSnapshot::load(path)?;
            }
            "default" | "clear" => {
                next.geometry = EditStore::default();
                next.native = signature_document();
                if action == "default" {
                    // Only editable desktop widgets are replaced. Wallpaper, Dock,
                    // status bar, pins and plugins keep their current configuration.
                    next.widgets = crate::desktop_template::desktop_widgets();
                } else {
                    for widget in next.widgets.values_mut() {
                        widget.enabled = false;
                    }
                    for layout in &mut next.native.layouts {
                        for zone in &mut layout.zones {
                            zone.items.clear();
                        }
                    }
                }
            }
            _ => return Err("Unknown desktop action".into()),
        }
        before.save("desktop-undo-v1.json")?;
        StateManager::update_settings(|state| {
            let by = &mut state.settings.by_widget;
            let current_widgets: HashMap<_, _> = by
                .others
                .iter()
                .filter(|(id, _)| is_editable_widget(id.as_str()))
                .map(|(id, widget)| (id.clone(), widget.clone()))
                .collect();
            if serde_json::to_value(&current_widgets)? != serde_json::to_value(&before.widgets)? {
                return Err("The desktop changed. Retry with the latest layout.".into());
            }
            by.others.retain(|id, _| !is_editable_widget(id.as_str()));
            by.others.extend(next.widgets);
            state.settings.sanitize()?;
            Ok(true)
        })?;
        AEVORA_LAYOUTS.restore_desktop(next.native)?;
        atomic_write_file(&EditStore::path(), &serde_json::to_vec(&next.geometry)?)?;
        *STORE.lock() = next.geometry;
        for (raw, window) in crate::app::get_app_handle().webview_windows() {
            if is_editable_label(&raw).is_some() {
                window.reload()?;
            }
        }
        Ok(status())
    }

    /// Lets Aevora Settings open the visual desktop editor and then close itself.
    pub fn aevora_desktop_edit_start(webview: tauri::WebviewWindow) -> crate::error::Result<()> {
        let label = WidgetWebviewLabel::try_from_raw(webview.label())?;
        if label.widget_id.to_string() != "@seelen/settings" {
            return Err("Desktop edit mode may only be started from Aevora Settings".into());
        }
        start_edit_mode_wait(Duration::from_millis(8000))
    }

    /// Clears saved desktop geometry overrides and returns editable widgets to their
    /// own default positions. User layout presets and settings are not touched.
    pub fn aevora_desktop_reset_layout(webview: tauri::WebviewWindow) -> crate::error::Result<()> {
        let label = WidgetWebviewLabel::try_from_raw(webview.label())?;
        if label.widget_id.to_string() != "@seelen/settings" {
            return Err("Desktop layout may only be reset from Aevora Settings".into());
        }
        let defaults = {
            let mut store = STORE.lock();
            store.overrides.clear();
            store.defaults.clone()
        };
        persist_store();
        for (widget_label, handle) in crate::widgets::loader::native_widget_windows() {
            if !is_editable_widget(&widget_label.widget_id.to_string()) {
                continue;
            }
            let widget_id = widget_label.widget_id.to_string();
            let key = geometry_key(&widget_label);
            if let Some(rect) = defaults.get(&key).or_else(|| defaults.get(&widget_id)) {
                let _ = Window::from(handle).set_rect(rect);
            } else if let Some(window) =
                crate::app::get_app_handle().get_webview_window(&widget_label.raw)
                && let Err(err) = window.reload()
            {
                log::warn!("aevora_desktop: failed to reload widget {widget_id}: {err}");
            }
        }
        Ok(())
    }
}

fn open_settings(route: Option<&'static str>) {
    std::thread::spawn(move || {
        let result = match route {
            Some(route) => crate::widgets::show_settings_at(route),
            None => crate::widgets::show_settings(),
        };
        result.log_error();
    });
}

// =============================================================================
// Edit overlay

#[derive(Clone)]
struct Target {
    key: String,
    widget_id: String,
    raw_label: String,
    title: String,
    hwnd: HWND,
    rect: Rect,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum DragKind {
    Move,
    Resize(usize),
}

#[derive(Clone)]
struct Drag {
    key: String,
    kind: DragKind,
    start_cursor: (i32, i32),
    start_rect: Rect,
}

#[derive(Clone, Copy)]
struct Guide {
    vertical: bool,
    pos: i32,
}

struct OverlaySurface {
    mem_dc: HDC,
    bitmap: HBITMAP,
    previous: HGDIOBJ,
}

impl Drop for OverlaySurface {
    fn drop(&mut self) {
        unsafe {
            SelectObject(self.mem_dc, self.previous);
            let _ = DeleteObject(HGDIOBJ(self.bitmap.0));
            let _ = DeleteDC(self.mem_dc);
        }
    }
}

struct EditRuntime {
    vx: i32,
    vy: i32,
    vw: i32,
    vh: i32,
    surface: OverlaySurface,
    graphics: Option<Graphics>,
    text_format: Option<IDWriteTextFormat>,
    target: Option<ID2D1DCRenderTarget>,
    targets: Vec<Target>,
    selected: Option<String>,
    drag: Option<Drag>,
    guides: Vec<Guide>,
    history: Vec<BTreeMap<String, Rect>>,
    history_index: usize,
    prev_esc: bool,
    prev_z: bool,
    prev_y: bool,
}

impl EditRuntime {
    fn new(vx: i32, vy: i32, vw: i32, vh: i32) -> Option<Self> {
        let bmi = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: vw.max(1),
                biHeight: -vh.max(1),
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            ..Default::default()
        };
        let mut bits: *mut core::ffi::c_void = std::ptr::null_mut();
        let mem_dc = unsafe { CreateCompatibleDC(None) };
        let bitmap = match unsafe {
            CreateDIBSection(Some(mem_dc), &bmi, DIB_RGB_COLORS, &mut bits, None, 0)
        } {
            Ok(bitmap) => bitmap,
            Err(err) => {
                log::warn!("aevora_desktop: failed to create overlay surface: {err}");
                unsafe {
                    let _ = DeleteDC(mem_dc);
                }
                return None;
            }
        };
        let previous = unsafe { SelectObject(mem_dc, HGDIOBJ(bitmap.0)) };

        let graphics = Graphics::new().ok();
        let family = if zh() {
            "Microsoft YaHei UI"
        } else {
            "Segoe UI"
        };
        let text_format = graphics.as_ref().and_then(|graphics| {
            graphics
                .create_text_format(
                    family,
                    13.0,
                    DWRITE_FONT_WEIGHT(500),
                    DWRITE_TEXT_ALIGNMENT_CENTER,
                )
                .or_else(|_| {
                    graphics.create_text_format(
                        "Segoe UI",
                        13.0,
                        DWRITE_FONT_WEIGHT(500),
                        DWRITE_TEXT_ALIGNMENT_CENTER,
                    )
                })
                .ok()
        });

        let targets = collect_targets();
        let (overrides, defaults_changed) = {
            let mut store = STORE.lock();
            let mut changed = false;
            for target in &targets {
                if !store.overrides.contains_key(&target.key)
                    && !store.defaults.contains_key(&target.key)
                {
                    store
                        .defaults
                        .insert(target.key.clone(), target.rect.clone());
                    changed = true;
                }
            }
            let snapshot = changed.then(|| store.clone());
            (store.overrides.clone(), snapshot)
        };
        if let Some(snapshot) = defaults_changed {
            snapshot.save();
        }
        Some(Self {
            vx,
            vy,
            vw,
            vh,
            surface: OverlaySurface {
                mem_dc,
                bitmap,
                previous,
            },
            graphics,
            text_format,
            target: None,
            targets,
            selected: None,
            drag: None,
            guides: Vec::new(),
            history: vec![overrides],
            history_index: 0,
            prev_esc: true,
            prev_z: true,
            prev_y: true,
        })
    }

    fn bounds(&self) -> Rect {
        Rect {
            left: self.vx,
            top: self.vy,
            right: self.vx + self.vw,
            bottom: self.vy + self.vh,
        }
    }

    fn target_index(&self, key: &str) -> Option<usize> {
        self.targets.iter().position(|target| target.key == key)
    }

    fn hint_text(&self) -> &'static str {
        label(
            "编辑桌面 · 拖动组件移动，拖动边角缩放 · 右键更多操作 · Esc 完成",
            "Edit desktop · drag to move, drag edges to resize · right click for more · Esc to finish",
        )
    }
}

fn target_title(label: &WidgetWebviewLabel) -> String {
    let lang = FULL_STATE.load().locale().clone();
    RESOURCES
        .widgets
        .read_sync(&label.widget_id, |_, widget| {
            widget.metadata.display_name.get(&lang).to_string()
        })
        .filter(|title| !title.trim().is_empty())
        .unwrap_or_else(|| label.widget_id.to_string())
}

fn collect_targets() -> Vec<Target> {
    let mut targets = Vec::new();
    for (label, handle) in crate::widgets::loader::native_widget_windows() {
        if !is_editable_widget(&label.widget_id.to_string()) {
            continue;
        }
        let hwnd = HWND(handle as *mut core::ffi::c_void);
        let window = Window::from(handle);
        if !window.is_visible() {
            continue;
        }
        let Ok(rect) = window.outer_rect() else {
            continue;
        };
        let widget_id = label.widget_id.to_string();
        let title = target_title(&label);
        targets.push(Target {
            key: geometry_key(&label),
            widget_id,
            raw_label: label.raw,
            title,
            hwnd,
            rect,
        });
    }
    targets
}

struct EditRunningGuard;

impl Drop for EditRunningGuard {
    fn drop(&mut self) {
        EDIT_RUNNING.store(false, Ordering::Release);
    }
}

type EditReadySender = std::sync::mpsc::Sender<std::result::Result<u64, String>>;

enum EditStart {
    Spawned,
    AlreadyRunning,
}

fn spawn_edit_mode(
    ready: Option<EditReadySender>,
    started_at: Instant,
) -> crate::error::Result<EditStart> {
    if !crate::aevora_tray::is_aevora_desktop_active() {
        return Err(label(
            "请先从托盘启用 Aevora 桌面",
            "Enable the Aevora desktop from the tray first",
        )
        .into());
    }
    if EDIT_RUNNING.swap(true, Ordering::AcqRel) {
        log::debug!("aevora_desktop: edit overlay start requested while already running");
        return Ok(EditStart::AlreadyRunning);
    }
    if let Err(err) = std::thread::Builder::new()
        .name("AevoraDesktopEdit".into())
        .spawn(move || {
            let _guard = EditRunningGuard;
            edit_thread_main(started_at, ready);
        })
    {
        EDIT_RUNNING.store(false, Ordering::Release);
        return Err(format!("Failed to start desktop editor: {err}").into());
    }
    Ok(EditStart::Spawned)
}

pub(crate) fn start_edit_mode() -> crate::error::Result<()> {
    spawn_edit_mode(None, Instant::now()).map(|_| ())
}

/// Used by the Settings button: only report success once the overlay is on
/// screen, so a failed or slow start surfaces an error instead of closing the
/// settings window behind a missing editor.
fn start_edit_mode_wait(timeout: Duration) -> crate::error::Result<()> {
    let started_at = Instant::now();
    let (sender, receiver) = std::sync::mpsc::channel();
    match spawn_edit_mode(Some(sender), started_at)? {
        EditStart::AlreadyRunning => return Ok(()),
        EditStart::Spawned => {}
    }
    match receiver.recv_timeout(timeout) {
        Ok(Ok(elapsed_ms)) => {
            log::info!("aevora_desktop: edit start command completed in {elapsed_ms} ms");
            Ok(())
        }
        Ok(Err(message)) => {
            log::warn!("aevora_desktop: edit overlay failed to start: {message}");
            Err(message.into())
        }
        Err(std::sync::mpsc::RecvTimeoutError::Timeout) => Err(label(
            "编辑桌面启动超时，请重试",
            "Desktop edit mode took too long to start. Please retry.",
        )
        .into()),
        Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => Err(label(
            "编辑桌面启动失败，请重试",
            "Desktop edit mode failed to start. Please retry.",
        )
        .into()),
    }
}

fn send_edit_ready(ready: &Option<EditReadySender>, result: std::result::Result<u64, String>) {
    if let Some(sender) = ready.as_ref() {
        let _ = sender.send(result);
    }
}

fn edit_thread_main(started_at: Instant, ready: Option<EditReadySender>) {
    unsafe {
        let Ok(module) = GetModuleHandleW(None) else {
            send_edit_ready(
                &ready,
                Err(label(
                    "无法初始化桌面编辑窗口",
                    "Unable to initialize the desktop editor",
                )
                .to_string()),
            );
            return;
        };
        let hinstance = HINSTANCE(module.0);
        let class_w = wide(EDIT_WINDOW_CLASS);
        let window_class = WNDCLASSW {
            lpfnWndProc: Some(edit_wndproc),
            hInstance: hinstance,
            lpszClassName: PCWSTR(class_w.as_ptr()),
            ..Default::default()
        };
        RegisterClassW(&window_class);

        let vx = GetSystemMetrics(SM_XVIRTUALSCREEN);
        let vy = GetSystemMetrics(SM_YVIRTUALSCREEN);
        let vw = GetSystemMetrics(SM_CXVIRTUALSCREEN).max(1);
        let vh = GetSystemMetrics(SM_CYVIRTUALSCREEN).max(1);
        let title_w = wide("Aevora Desktop Edit");
        let Ok(hwnd) = CreateWindowExW(
            WS_EX_LAYERED | WS_EX_TOOLWINDOW | WS_EX_TOPMOST | WS_EX_NOACTIVATE,
            PCWSTR(class_w.as_ptr()),
            PCWSTR(title_w.as_ptr()),
            WS_POPUP,
            vx,
            vy,
            vw,
            vh,
            None,
            None,
            Some(hinstance),
            None,
        ) else {
            log::warn!("aevora_desktop: failed to create edit overlay window");
            send_edit_ready(
                &ready,
                Err(label(
                    "无法创建桌面编辑窗口",
                    "Unable to create the desktop edit overlay",
                )
                .to_string()),
            );
            return;
        };

        let runtime = EditRuntime::new(vx, vy, vw, vh);
        if runtime.is_none() {
            let _ = DestroyWindow(hwnd);
            send_edit_ready(
                &ready,
                Err(label(
                    "无法初始化桌面编辑画面",
                    "Unable to initialize the desktop edit overlay",
                )
                .to_string()),
            );
            return;
        }
        EDIT.with(|cell| *cell.borrow_mut() = runtime);
        EDIT_HWND.store(hwnd.0 as isize, Ordering::Release);
        render_overlay(hwnd);
        let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
        SetTimer(Some(hwnd), EDIT_TIMER_ID, 30, None);
        let target_count = EDIT.with(|cell| {
            cell.borrow()
                .as_ref()
                .map(|runtime| runtime.targets.len())
                .unwrap_or(0)
        });
        let elapsed_ms = started_at.elapsed().as_millis().max(1) as u64;
        send_edit_ready(&ready, Ok(elapsed_ms));
        log::info!(
            "aevora_desktop: edit overlay ready in {elapsed_ms} ms ({target_count} targets)"
        );

        let mut msg = MSG::default();
        while GetMessageW(&mut msg, None, 0, 0).as_bool() {
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }

        let _ = KillTimer(Some(hwnd), EDIT_TIMER_ID);
        EDIT_HWND.store(0, Ordering::Release);
        persist_store();
        EDIT.with(|cell| *cell.borrow_mut() = None);
    }
}

unsafe extern "system" fn edit_wndproc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    match msg {
        WM_MOUSEACTIVATE => LRESULT(MA_NOACTIVATE as isize),
        WM_PAINT => {
            unsafe {
                let mut ps = PAINTSTRUCT::default();
                let _ = BeginPaint(hwnd, &mut ps);
                let _ = EndPaint(hwnd, &ps);
            }
            render_overlay(hwnd);
            LRESULT(0)
        }
        // Per-pixel layered windows are updated explicitly through UpdateLayeredWindow;
        // invalidating them is not enough to receive WM_PAINT, so callers repaint directly.
        WM_ERASEBKGND => LRESULT(1),
        WM_TIMER => {
            if wparam.0 == EDIT_TIMER_ID {
                timer_tick(hwnd);
            }
            LRESULT(0)
        }
        WM_LBUTTONDOWN => {
            on_left_down(hwnd, lparam);
            LRESULT(0)
        }
        WM_MOUSEMOVE => {
            on_mouse_move(hwnd, lparam);
            LRESULT(0)
        }
        WM_LBUTTONUP => {
            on_left_up(hwnd);
            LRESULT(0)
        }
        WM_CAPTURECHANGED => {
            EDIT.with(|cell| {
                if let Ok(mut borrow) = cell.try_borrow_mut()
                    && let Some(runtime) = borrow.as_mut()
                    && runtime.drag.take().is_some()
                {
                    runtime.guides.clear();
                }
            });
            if edit_active() {
                render_overlay(hwnd);
            }
            LRESULT(0)
        }
        WM_RBUTTONUP => {
            unsafe { show_edit_menu(hwnd) };
            LRESULT(0)
        }
        WM_CLOSE => {
            unsafe {
                let _ = DestroyWindow(hwnd);
            }
            LRESULT(0)
        }
        WM_DESTROY => {
            unsafe { PostQuitMessage(0) };
            LRESULT(0)
        }
        _ => unsafe { DefWindowProcW(hwnd, msg, wparam, lparam) },
    }
}

fn timer_tick(hwnd: HWND) {
    let esc = unsafe { GetAsyncKeyState(0x1B) } < 0;
    let ctrl = unsafe { GetAsyncKeyState(0x11) } < 0;
    let z = unsafe { GetAsyncKeyState(0x5A) } < 0;
    let y = unsafe { GetAsyncKeyState(0x59) } < 0;

    let mut exit = false;
    let mut undo_now = false;
    let mut redo_now = false;
    let mut changed = false;

    EDIT.with(|cell| {
        let Ok(mut borrow) = cell.try_borrow_mut() else {
            return;
        };
        let Some(runtime) = borrow.as_mut() else {
            return;
        };
        let esc_edge = esc && !runtime.prev_esc;
        let undo_edge = ctrl && z && !runtime.prev_z;
        let redo_edge = ctrl && y && !runtime.prev_y;
        runtime.prev_esc = esc;
        runtime.prev_z = z;
        runtime.prev_y = y;
        if esc_edge {
            exit = true;
        }
        if undo_edge {
            undo_now = true;
        }
        if redo_edge {
            redo_now = true;
        }

        // Drop targets whose windows were closed or hidden meanwhile.
        let before = runtime.targets.len();
        runtime.targets.retain(|target| unsafe {
            IsWindow(Some(target.hwnd)).as_bool() && IsWindowVisible(target.hwnd).as_bool()
        });
        if runtime.targets.len() != before {
            changed = true;
            if let Some(selected) = runtime.selected.as_ref()
                && !runtime.targets.iter().any(|target| &target.key == selected)
            {
                runtime.selected = None;
            }
            if let Some(drag) = runtime.drag.as_ref()
                && !runtime.targets.iter().any(|target| target.key == drag.key)
            {
                runtime.drag = None;
                runtime.guides.clear();
            }
        }
        // Keep the overlay in sync with live geometry (e.g. a widget restored its own default).
        let dragging_id = runtime.drag.as_ref().map(|drag| drag.key.clone());
        for target in &mut runtime.targets {
            if dragging_id.as_deref() == Some(target.key.as_str()) {
                continue;
            }
            if let Ok(rect) = Window::from(target.hwnd).outer_rect()
                && rect != target.rect
            {
                target.rect = rect;
                changed = true;
            }
        }
    });

    if exit || !crate::aevora_tray::is_aevora_desktop_active() {
        unsafe {
            let _ = PostMessageW(Some(hwnd), WM_CLOSE, WPARAM(0), LPARAM(0));
        }
        return;
    }
    if undo_now {
        changed |= undo();
    }
    if redo_now {
        changed |= redo();
    }
    if changed {
        render_overlay(hwnd);
    }
}

fn client_to_screen(runtime: &EditRuntime, lparam: LPARAM) -> (i32, i32) {
    let x = (lparam.0 & 0xffff) as i16 as i32;
    let y = ((lparam.0 >> 16) & 0xffff) as i16 as i32;
    (x + runtime.vx, y + runtime.vy)
}

fn handle_points(rect: &Rect) -> [(i32, i32); 8] {
    let cx = (rect.left + rect.right) / 2;
    let cy = (rect.top + rect.bottom) / 2;
    [
        (rect.left, rect.top),
        (cx, rect.top),
        (rect.right, rect.top),
        (rect.right, cy),
        (rect.right, rect.bottom),
        (cx, rect.bottom),
        (rect.left, rect.bottom),
        (rect.left, cy),
    ]
}

fn hit_handle(runtime: &EditRuntime, sx: i32, sy: i32) -> Option<usize> {
    let selected = runtime.selected.as_ref()?;
    let target = runtime
        .targets
        .iter()
        .find(|target| &target.key == selected)?;
    for (index, (hx, hy)) in handle_points(&target.rect).into_iter().enumerate() {
        if (sx - hx).abs() <= HANDLE_GRAB && (sy - hy).abs() <= HANDLE_GRAB {
            return Some(index);
        }
    }
    None
}

fn hit_target(runtime: &EditRuntime, sx: i32, sy: i32) -> Option<usize> {
    runtime.targets.iter().position(|target| {
        sx >= target.rect.left
            && sx < target.rect.right
            && sy >= target.rect.top
            && sy < target.rect.bottom
    })
}

fn on_left_down(hwnd: HWND, lparam: LPARAM) {
    let mut selected_changed = false;
    EDIT.with(|cell| {
        let Ok(mut borrow) = cell.try_borrow_mut() else {
            return;
        };
        let Some(runtime) = borrow.as_mut() else {
            return;
        };
        let (sx, sy) = client_to_screen(runtime, lparam);
        if let Some(handle) = hit_handle(runtime, sx, sy) {
            if let Some(selected) = runtime.selected.clone()
                && let Some(index) = runtime.target_index(&selected)
            {
                let rect = runtime.targets[index].rect.clone();
                runtime.drag = Some(Drag {
                    key: selected,
                    kind: DragKind::Resize(handle),
                    start_cursor: (sx, sy),
                    start_rect: rect,
                });
                runtime.guides.clear();
                unsafe {
                    SetCapture(hwnd);
                }
            }
            return;
        }
        if let Some(index) = hit_target(runtime, sx, sy) {
            let key = runtime.targets[index].key.clone();
            let rect = runtime.targets[index].rect.clone();
            if runtime.selected.as_deref() != Some(key.as_str()) {
                runtime.selected = Some(key.clone());
                selected_changed = true;
            }
            runtime.drag = Some(Drag {
                key,
                kind: DragKind::Move,
                start_cursor: (sx, sy),
                start_rect: rect,
            });
            runtime.guides.clear();
            unsafe {
                SetCapture(hwnd);
            }
        } else if runtime.selected.is_some() {
            runtime.selected = None;
            selected_changed = true;
        }
    });
    if selected_changed {
        render_overlay(hwnd);
    }
}

fn on_mouse_move(hwnd: HWND, lparam: LPARAM) {
    let mut changed = false;
    EDIT.with(|cell| {
        let Ok(mut borrow) = cell.try_borrow_mut() else {
            return;
        };
        let Some(runtime) = borrow.as_mut() else {
            return;
        };
        let Some(drag) = runtime.drag.clone() else {
            return;
        };
        let (sx, sy) = client_to_screen(runtime, lparam);
        let dx = sx - drag.start_cursor.0;
        let dy = sy - drag.start_cursor.1;
        // Ignore the tiny jitter of a simple click so it never snaps/commits a widget.
        if dx.abs() + dy.abs() < 4 {
            return;
        }
        let bounds = runtime.bounds();
        let others: Vec<Rect> = runtime
            .targets
            .iter()
            .filter(|target| target.key != drag.key)
            .map(|target| target.rect.clone())
            .collect();

        let (new_rect, guides) = match drag.kind {
            DragKind::Move => snap_move(&drag.start_rect, dx, dy, &others, &bounds),
            DragKind::Resize(handle) => {
                snap_resize(&drag.start_rect, handle, dx, dy, &others, &bounds)
            }
        };
        let mut moved = false;
        if let Some(index) = runtime.target_index(&drag.key) {
            let target = &mut runtime.targets[index];
            if target.rect != new_rect {
                target.rect = new_rect.clone();
                let _ = Window::from(target.hwnd).set_rect(&new_rect);
                moved = true;
            }
        }
        if moved {
            runtime.guides = guides;
            changed = true;
        }
    });
    if changed {
        render_overlay(hwnd);
    }
}

fn on_left_up(hwnd: HWND) {
    let mut committed = false;
    let mut should_repaint = false;
    EDIT.with(|cell| {
        let Ok(mut borrow) = cell.try_borrow_mut() else {
            return;
        };
        let Some(runtime) = borrow.as_mut() else {
            return;
        };
        if let Some(drag) = runtime.drag.take() {
            runtime.guides.clear();
            if let Some(index) = runtime.target_index(&drag.key) {
                let rect = runtime.targets[index].rect.clone();
                if rect != drag.start_rect {
                    {
                        let mut store = STORE.lock();
                        if !store.overrides.contains_key(&drag.key)
                            && !store.defaults.contains_key(&drag.key)
                        {
                            store
                                .defaults
                                .insert(drag.key.clone(), drag.start_rect.clone());
                        }
                        store.overrides.insert(drag.key.clone(), rect.clone());
                        runtime.push_history(store.overrides.clone());
                    }
                    persist_store();
                    committed = true;
                }
            }
            should_repaint = true;
        }
    });
    if committed || should_repaint {
        unsafe {
            let _ = ReleaseCapture();
        }
        render_overlay(hwnd);
    }
}

impl EditRuntime {
    fn push_history(&mut self, snapshot: BTreeMap<String, Rect>) {
        if self.history_index + 1 < self.history.len() {
            self.history.truncate(self.history_index + 1);
        }
        if self.history.last() == Some(&snapshot) {
            return;
        }
        self.history.push(snapshot);
        self.history_index = self.history.len() - 1;
    }

    fn can_undo(&self) -> bool {
        self.history_index > 0
    }

    fn can_redo(&self) -> bool {
        self.history_index + 1 < self.history.len()
    }

    fn apply_snapshot(&mut self, snapshot: BTreeMap<String, Rect>) {
        let (overrides, defaults) = {
            let mut store = STORE.lock();
            store.overrides = snapshot;
            (store.overrides.clone(), store.defaults.clone())
        };
        persist_store();
        for target in &mut self.targets {
            if let Some(rect) = overrides.get(&target.key).cloned() {
                let _ = Window::from(target.hwnd).set_rect(&rect);
                target.rect = rect;
            } else if let Some(rect) = defaults.get(&target.key).cloned() {
                let _ = Window::from(target.hwnd).set_rect(&rect);
                target.rect = rect;
            } else if let Some(webview) =
                crate::app::get_app_handle().get_webview_window(&target.raw_label)
            {
                allow_self_position_for(&target.widget_id, Duration::from_millis(1500));
                if let Err(err) = webview.reload() {
                    log::warn!(
                        "aevora_desktop: failed to reload widget {}: {err}",
                        target.raw_label
                    );
                }
            }
        }
    }
}

fn undo() -> bool {
    let done = EDIT.with(|cell| {
        let Ok(mut borrow) = cell.try_borrow_mut() else {
            return false;
        };
        let Some(runtime) = borrow.as_mut() else {
            return false;
        };
        if !runtime.can_undo() {
            return false;
        }
        runtime.history_index -= 1;
        let snapshot = runtime.history[runtime.history_index].clone();
        runtime.apply_snapshot(snapshot);
        true
    });
    if done {
        render_current();
    }
    done
}

fn redo() -> bool {
    let done = EDIT.with(|cell| {
        let Ok(mut borrow) = cell.try_borrow_mut() else {
            return false;
        };
        let Some(runtime) = borrow.as_mut() else {
            return false;
        };
        if !runtime.can_redo() {
            return false;
        }
        runtime.history_index += 1;
        let snapshot = runtime.history[runtime.history_index].clone();
        runtime.apply_snapshot(snapshot);
        true
    });
    if done {
        render_current();
    }
    done
}

fn restore_default_layout() {
    let done = EDIT.with(|cell| {
        let Ok(mut borrow) = cell.try_borrow_mut() else {
            return false;
        };
        let Some(runtime) = borrow.as_mut() else {
            return false;
        };
        let defaults = STORE.lock().defaults.clone();
        let mut restored = BTreeMap::new();
        for target in &runtime.targets {
            if let Some(rect) = defaults.get(&target.key).cloned() {
                restored.insert(target.key.clone(), rect);
            }
        }
        runtime.push_history(restored.clone());
        runtime.apply_snapshot(restored);
        true
    });
    if done {
        render_current();
    }
}

fn render_current() {
    let hwnd = EDIT_HWND.load(Ordering::Acquire);
    if hwnd != 0 {
        render_overlay(HWND(hwnd as *mut core::ffi::c_void));
    }
}

fn hide_selected_widget() {
    let selected = EDIT.with(|cell| {
        let borrow = cell.try_borrow().ok()?;
        let runtime = borrow.as_ref()?;
        let selected = runtime.selected.as_ref()?;
        runtime
            .targets
            .iter()
            .find(|target| &target.key == selected)
            .map(|target| (target.widget_id.clone(), target.key.clone()))
    });
    let Some((widget_id, key)) = selected else {
        return;
    };
    std::thread::spawn(move || {
        let id = WidgetId::from(widget_id.as_str());
        if let Err(err) = StateManager::update_settings(move |state| {
            let by = &mut state.settings.by_widget;
            if widget_id == crate::desktop_template::WORKSPACE {
                if let Some(instances) = by
                    .others
                    .get_mut(&id)
                    .and_then(|root| root.instances.as_mut())
                {
                    instances.retain(|uuid, _| !key.ends_with(&uuid.to_string()));
                    if instances.is_empty() {
                        by.set_enabled(&id, false);
                    }
                }
            } else {
                by.set_enabled(&id, false);
            }
            state.settings.sanitize()?;
            Ok(true)
        }) {
            log::warn!("aevora_desktop: failed to save settings: {err}");
            return;
        }
        crate::backups::application::on_settings_saved();
    });
}

unsafe fn show_edit_menu(owner: HWND) {
    let (can_undo, can_redo, selected_title) = EDIT.with(|cell| {
        let Ok(borrow) = cell.try_borrow() else {
            return (false, false, None);
        };
        match borrow.as_ref() {
            Some(runtime) => {
                let title = runtime.selected.as_ref().and_then(|selected| {
                    runtime
                        .targets
                        .iter()
                        .find(|target| &target.key == selected)
                        .map(|target| target.title.clone())
                });
                (runtime.can_undo(), runtime.can_redo(), title)
            }
            None => (false, false, None),
        }
    });

    let mut pt = POINT::default();
    let _ = unsafe { GetCursorPos(&mut pt) };

    let finish = label("完成编辑", "Finish editing");
    let undo_text = label("撤销 (Ctrl+Z)", "Undo (Ctrl+Z)");
    let redo_text = label("重做 (Ctrl+Y)", "Redo (Ctrl+Y)");
    let reset = label("恢复默认布局", "Restore default layout");
    let add = label("添加组件…", "Add component…");
    let wallpaper = label("更换壁纸…", "Change wallpaper…");
    let settings = label("设置…", "Settings…");
    let hide_label = match selected_title.as_deref() {
        Some(title) => format!("{} {}", label("隐藏组件：", "Hide component:"), title),
        None => label("隐藏所选组件", "Hide selected component").to_string(),
    };

    let mut entries: Vec<(usize, String)> = vec![(1, finish.to_string()), (0, String::new())];
    if can_undo {
        entries.push((2, undo_text.to_string()));
    }
    if can_redo {
        entries.push((3, redo_text.to_string()));
    }
    if can_undo || can_redo {
        entries.push((0, String::new()));
    }
    entries.push((4, reset.to_string()));
    if selected_title.is_some() {
        entries.push((5, hide_label));
    }
    entries.push((0, String::new()));
    entries.push((6, add.to_string()));
    if selected_title.is_some() {
        entries.push((
            9,
            label("编辑工作区与快捷入口…", "Edit workspaces and shortcuts…").into(),
        ));
    }
    entries.push((7, wallpaper.to_string()));
    entries.push((8, settings.to_string()));

    let chosen = unsafe {
        let Ok(menu) = CreatePopupMenu() else {
            return;
        };
        for (id, text) in &entries {
            if *id == 0 {
                let _ = AppendMenuW(menu, MF_SEPARATOR, 0, PCWSTR::null());
            } else {
                let text_w = wide(text);
                let _ = AppendMenuW(menu, MF_STRING, *id, PCWSTR(text_w.as_ptr()));
            }
        }
        // This HWND received the click itself. Never inject a key to steal focus.
        let _ = SetForegroundWindow(owner);
        let result = TrackPopupMenu(
            menu,
            TPM_RIGHTBUTTON | TPM_RETURNCMD,
            pt.x,
            pt.y,
            Some(0),
            owner,
            None,
        );
        let _ = DestroyMenu(menu);
        let _ = PostMessageW(Some(owner), WM_NULL, WPARAM(0), LPARAM(0));
        result.0 as usize
    };

    match chosen {
        1 => unsafe {
            let _ = PostMessageW(Some(owner), WM_CLOSE, WPARAM(0), LPARAM(0));
        },
        2 => {
            undo();
        }
        3 => {
            redo();
        }
        4 => restore_default_layout(),
        5 => hide_selected_widget(),
        6 | 9 => {
            unsafe {
                let _ = DestroyWindow(owner);
            }
            open_settings(Some(if chosen == 9 {
                "/components#workspace-manager"
            } else {
                "/components"
            }));
        }
        7 => {
            unsafe {
                let _ = DestroyWindow(owner);
            }
            open_settings(Some("/desktop"));
        }
        8 => {
            unsafe {
                let _ = DestroyWindow(owner);
            }
            open_settings(None);
        }
        _ => {}
    }
}

// =============================================================================
// Snapping

fn snap_axis_move(
    pos: i32,
    size: i32,
    edge_lines: &[i32],
    center_lines: &[i32],
) -> (i32, Option<i32>) {
    let grid_pos = ((pos + GRID / 2).div_euclid(GRID)) * GRID;
    let mut best: Option<(i32, i32, i32)> = None; // (distance, pos, guide)
    let mut consider = |delta: i32, guide: i32| {
        let distance = delta.abs();
        if distance <= SNAP_DISTANCE && (best.is_none() || distance < best.unwrap().0) {
            best = Some((distance, pos + delta, guide));
        }
    };
    for &line in edge_lines {
        consider(line - pos, line);
        consider(line - (pos + size), line);
    }
    for &line in center_lines {
        consider(line - (pos + size / 2), line);
    }
    match best {
        Some((_, snapped, guide)) => (snapped, Some(guide)),
        None => (grid_pos, None),
    }
}

fn snap_edge_value(value: i32, lines: &[i32]) -> (i32, Option<i32>) {
    let grid_value = ((value + GRID / 2).div_euclid(GRID)) * GRID;
    let mut best: Option<(i32, i32)> = None;
    for &line in lines {
        let distance = (line - value).abs();
        if distance <= SNAP_DISTANCE && (best.is_none() || distance < best.unwrap().0) {
            best = Some((distance, line));
        }
    }
    match best {
        Some((_, line)) => (line, Some(line)),
        None => (grid_value, None),
    }
}

fn axis_lines(others: &[Rect], bounds: &Rect, axis_x: bool) -> (Vec<i32>, Vec<i32>) {
    let mut edges = Vec::new();
    let mut centers = Vec::new();
    if axis_x {
        edges.push(bounds.left);
        edges.push(bounds.right);
        centers.push((bounds.left + bounds.right) / 2);
        for other in others {
            edges.push(other.left);
            edges.push(other.right);
            centers.push((other.left + other.right) / 2);
        }
    } else {
        edges.push(bounds.top);
        edges.push(bounds.bottom);
        centers.push((bounds.top + bounds.bottom) / 2);
        for other in others {
            edges.push(other.top);
            edges.push(other.bottom);
            centers.push((other.top + other.bottom) / 2);
        }
    }
    (edges, centers)
}

fn snap_move(rect: &Rect, dx: i32, dy: i32, others: &[Rect], bounds: &Rect) -> (Rect, Vec<Guide>) {
    let width = rect.width();
    let height = rect.height();
    let raw_left = rect.left + dx;
    let raw_top = rect.top + dy;
    let (x_edges, x_centers) = axis_lines(others, bounds, true);
    let (y_edges, y_centers) = axis_lines(others, bounds, false);
    let (left, gx) = snap_axis_move(raw_left, width, &x_edges, &x_centers);
    let (top, gy) = snap_axis_move(raw_top, height, &y_edges, &y_centers);
    let mut guides = Vec::new();
    if let Some(pos) = gx {
        guides.push(Guide {
            vertical: true,
            pos,
        });
    }
    if let Some(pos) = gy {
        guides.push(Guide {
            vertical: false,
            pos,
        });
    }
    (
        Rect {
            left,
            top,
            right: left + width,
            bottom: top + height,
        },
        guides,
    )
}

fn snap_resize(
    rect: &Rect,
    handle: usize,
    dx: i32,
    dy: i32,
    others: &[Rect],
    bounds: &Rect,
) -> (Rect, Vec<Guide>) {
    let (x_edges, _) = axis_lines(others, bounds, true);
    let (y_edges, _) = axis_lines(others, bounds, false);
    let mut left = rect.left;
    let mut top = rect.top;
    let mut right = rect.right;
    let mut bottom = rect.bottom;
    let mut guides = Vec::new();
    let moves_left = matches!(handle, 0 | 6 | 7);
    let moves_right = matches!(handle, 2..=4);
    let moves_top = matches!(handle, 0..=2);
    let moves_bottom = matches!(handle, 4..=6);
    if moves_left {
        let (value, guide) = snap_edge_value(rect.left + dx, &x_edges);
        left = value;
        if let Some(pos) = guide {
            guides.push(Guide {
                vertical: true,
                pos,
            });
        }
    }
    if moves_right {
        let (value, guide) = snap_edge_value(rect.right + dx, &x_edges);
        right = value;
        if let Some(pos) = guide {
            guides.push(Guide {
                vertical: true,
                pos,
            });
        }
    }
    if moves_top {
        let (value, guide) = snap_edge_value(rect.top + dy, &y_edges);
        top = value;
        if let Some(pos) = guide {
            guides.push(Guide {
                vertical: false,
                pos,
            });
        }
    }
    if moves_bottom {
        let (value, guide) = snap_edge_value(rect.bottom + dy, &y_edges);
        bottom = value;
        if let Some(pos) = guide {
            guides.push(Guide {
                vertical: false,
                pos,
            });
        }
    }
    if right - left < MIN_WIDTH {
        if moves_left {
            left = right - MIN_WIDTH;
        } else {
            right = left + MIN_WIDTH;
        }
    }
    if bottom - top < MIN_HEIGHT {
        if moves_top {
            top = bottom - MIN_HEIGHT;
        } else {
            bottom = top + MIN_HEIGHT;
        }
    }
    (
        Rect {
            left,
            top,
            right,
            bottom,
        },
        guides,
    )
}

// =============================================================================
// Overlay rendering

fn render_overlay(hwnd: HWND) {
    EDIT.with(|cell| {
        let Ok(mut borrow) = cell.try_borrow_mut() else {
            return;
        };
        let Some(runtime) = borrow.as_mut() else {
            return;
        };
        let Some(graphics) = runtime.graphics.as_ref() else {
            return;
        };
        if runtime.target.is_none() {
            let props = D2D1_RENDER_TARGET_PROPERTIES {
                r#type: D2D1_RENDER_TARGET_TYPE_DEFAULT,
                pixelFormat: D2D1_PIXEL_FORMAT {
                    format: DXGI_FORMAT_B8G8R8A8_UNORM,
                    alphaMode: D2D1_ALPHA_MODE_PREMULTIPLIED,
                },
                dpiX: 96.0,
                dpiY: 96.0,
                usage: D2D1_RENDER_TARGET_USAGE_NONE,
                minLevel: D2D1_FEATURE_LEVEL_DEFAULT,
            };
            let created = unsafe { graphics.factory.CreateDCRenderTarget(&props) };
            match created {
                Ok(target) => {
                    let subrect = RECT {
                        left: 0,
                        top: 0,
                        right: runtime.vw,
                        bottom: runtime.vh,
                    };
                    if let Err(err) = unsafe { target.BindDC(runtime.surface.mem_dc, &subrect) } {
                        log::warn!("aevora_desktop: overlay BindDC failed: {err}");
                        return;
                    }
                    runtime.target = Some(target);
                }
                Err(err) => {
                    log::warn!("aevora_desktop: overlay target failed: {err}");
                    return;
                }
            }
        }
        let end_result = match runtime.target.as_ref() {
            Some(target) => unsafe {
                target.BeginDraw();
                target.Clear(Some(&graphics::color(0.0, 0.0, 0.0, 0.0)));
                draw_scene(graphics, target, runtime);
                target.EndDraw(None, None)
            },
            None => return,
        };
        if let Err(err) = end_result {
            log::warn!("aevora_desktop: overlay EndDraw failed: {err}");
            runtime.target = None;
            return;
        }
        let pt_dst = POINT {
            x: runtime.vx,
            y: runtime.vy,
        };
        let size = SIZE {
            cx: runtime.vw,
            cy: runtime.vh,
        };
        let pt_src = POINT { x: 0, y: 0 };
        let blend = BLENDFUNCTION {
            BlendOp: AC_SRC_OVER as u8,
            BlendFlags: 0,
            SourceConstantAlpha: 255,
            AlphaFormat: AC_SRC_ALPHA as u8,
        };
        let result = unsafe {
            UpdateLayeredWindow(
                hwnd,
                None,
                Some(&pt_dst as *const POINT),
                Some(&size as *const SIZE),
                Some(runtime.surface.mem_dc),
                Some(&pt_src as *const POINT),
                COLORREF(0),
                Some(&blend as *const BLENDFUNCTION),
                ULW_ALPHA,
            )
        };
        if let Err(err) = result {
            log::warn!("aevora_desktop: UpdateLayeredWindow failed: {err}");
        }
    });
}

fn fill_rect(
    rt: &ID2D1RenderTarget,
    brush: &ID2D1SolidColorBrush,
    left: f32,
    top: f32,
    right: f32,
    bottom: f32,
) {
    if right <= left || bottom <= top {
        return;
    }
    unsafe {
        rt.FillRectangle(
            &D2D_RECT_F {
                left,
                top,
                right,
                bottom,
            },
            brush,
        );
    }
}

fn stroke_rect(
    rt: &ID2D1RenderTarget,
    brush: &ID2D1SolidColorBrush,
    left: f32,
    top: f32,
    right: f32,
    bottom: f32,
    thickness: f32,
) {
    fill_rect(rt, brush, left, top, right, top + thickness);
    fill_rect(rt, brush, left, bottom - thickness, right, bottom);
    fill_rect(
        rt,
        brush,
        left,
        top + thickness,
        left + thickness,
        bottom - thickness,
    );
    fill_rect(
        rt,
        brush,
        right - thickness,
        top + thickness,
        right,
        bottom - thickness,
    );
}

fn accent_rgb() -> (f32, f32, f32) {
    let color = unsafe { GetSysColor(COLOR_HIGHLIGHT) };
    let r = (color & 0xff) as f32 / 255.0;
    let g = ((color >> 8) & 0xff) as f32 / 255.0;
    let b = ((color >> 16) & 0xff) as f32 / 255.0;
    (r.max(0.25), g.max(0.35), b.max(0.55))
}

fn draw_scene(graphics: &Graphics, rt: &ID2D1RenderTarget, runtime: &EditRuntime) {
    let _ = graphics;
    let (ar, ag, ab) = accent_rgb();
    let brushes = unsafe {
        (
            rt.CreateSolidColorBrush(&graphics::color(ar, ag, ab, 0.95), None),
            rt.CreateSolidColorBrush(&graphics::color(ar, ag, ab, 0.16), None),
            rt.CreateSolidColorBrush(&graphics::color(0.04, 0.05, 0.07, 0.08), None),
            rt.CreateSolidColorBrush(&graphics::color(1.0, 1.0, 1.0, 1.0), None),
            rt.CreateSolidColorBrush(&graphics::color(0.07, 0.08, 0.10, 0.92), None),
            rt.CreateSolidColorBrush(&graphics::color(0.95, 0.96, 0.98, 1.0), None),
            rt.CreateSolidColorBrush(&graphics::color(ar, ag, ab, 0.85), None),
        )
    };
    let (
        Ok(border),
        Ok(selected_fill),
        Ok(idle_fill),
        Ok(handle),
        Ok(hint_bg),
        Ok(hint_text),
        Ok(guide),
    ) = brushes
    else {
        return;
    };
    let ox = runtime.vx as f32;
    let oy = runtime.vy as f32;

    for target in &runtime.targets {
        let left = target.rect.left as f32 - ox;
        let top = target.rect.top as f32 - oy;
        let right = target.rect.right as f32 - ox;
        let bottom = target.rect.bottom as f32 - oy;
        if right <= left || bottom <= top {
            continue;
        }
        let selected = runtime.selected.as_deref() == Some(target.key.as_str());
        fill_rect(
            rt,
            if selected { &selected_fill } else { &idle_fill },
            left,
            top,
            right,
            bottom,
        );
        if selected {
            stroke_rect(rt, &border, left, top, right, bottom, 2.0);
            for (hx, hy) in handle_points(&target.rect) {
                let x = hx as f32 - ox;
                let y = hy as f32 - oy;
                fill_rect(
                    rt,
                    &handle,
                    x - HANDLE_HALF as f32,
                    y - HANDLE_HALF as f32,
                    x + HANDLE_HALF as f32,
                    y + HANDLE_HALF as f32,
                );
                stroke_rect(
                    rt,
                    &border,
                    x - HANDLE_HALF as f32,
                    y - HANDLE_HALF as f32,
                    x + HANDLE_HALF as f32,
                    y + HANDLE_HALF as f32,
                    1.0,
                );
            }
        } else {
            stroke_rect(rt, &border, left, top, right, bottom, 1.0);
        }
    }

    for hint in &runtime.guides {
        if hint.vertical {
            let x = hint.pos as f32 - ox;
            fill_rect(rt, &guide, x - 0.5, 0.0, x + 0.5, runtime.vh as f32);
        } else {
            let y = hint.pos as f32 - oy;
            fill_rect(rt, &guide, 0.0, y - 0.5, runtime.vw as f32, y + 0.5);
        }
    }

    // Hint bar (flat, top centered below the toolbar).
    let hint_w = 640.0_f32.min(runtime.vw as f32 - 40.0).max(200.0);
    let hint_h = 34.0_f32;
    let hint_x = (runtime.vw as f32 - hint_w) / 2.0;
    let hint_y = 54.0_f32;
    fill_rect(
        rt,
        &hint_bg,
        hint_x,
        hint_y,
        hint_x + hint_w,
        hint_y + hint_h,
    );
    if let Some(format) = runtime.text_format.as_ref() {
        let units: Vec<u16> = runtime.hint_text().encode_utf16().collect();
        let rect = D2D_RECT_F {
            left: hint_x + 12.0,
            top: hint_y,
            right: hint_x + hint_w - 12.0,
            bottom: hint_y + hint_h,
        };
        unsafe {
            rt.DrawText(
                &units,
                format,
                &rect,
                &hint_text,
                D2D1_DRAW_TEXT_OPTIONS_CLIP,
                DWRITE_MEASURING_MODE_NATURAL,
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rect(left: i32, top: i32, right: i32, bottom: i32) -> Rect {
        Rect {
            left,
            top,
            right,
            bottom,
        }
    }

    #[test]
    fn snapping_rounds_to_grid_when_no_edge_is_near() {
        assert_eq!(
            snap_axis_move(100, 200, &[0, 400, 600, 1920], &[500, 960]),
            (104, None)
        );
        assert_eq!(snap_edge_value(150, &[0, 300]), (152, None));
    }

    #[test]
    fn snapping_prefers_the_closest_edge_or_center_within_threshold() {
        // Right edge at 497 is 3 px from the guide at 500, so the whole rect moves by 3 px.
        assert_eq!(snap_axis_move(303, 194, &[500], &[]), (306, Some(500)));
        // Center at 200 is 4 px from the center guide at 204.
        assert_eq!(snap_axis_move(100, 200, &[], &[204]), (104, Some(204)));
        assert_eq!(snap_edge_value(304, &[0, 300, 1920]), (300, Some(300)));
    }

    #[test]
    fn move_snaps_to_another_widget_edge_and_emits_a_guide() {
        let moving = rect(102, 102, 302, 222);
        let other = rect(300, 400, 500, 500);
        let bounds = rect(0, 0, 1920, 1080);
        let (moved, guides) = snap_move(&moving, 0, 0, &[other], &bounds);
        assert_eq!(moved, rect(100, 104, 300, 224));
        assert!(
            guides
                .iter()
                .any(|guide| guide.vertical && guide.pos == 300)
        );
        assert_eq!(guides.len(), 1);
    }

    #[test]
    fn legacy_layout_snapshot_migration_only_keeps_editable_desktop_widgets() {
        let value = serde_json::json!({
            "version": 1,
            "widgets": {
                "@seelen/weg": { "enabled": true },
                "@seelen/fancy-toolbar": { "enabled": true },
                "@local/aevora-workspace": { "enabled": true, "$instances": {} }
            },
            "geometry": { "version": 1, "overrides": {}, "defaults": {}, "targets": [] },
            "native": {},
            "pins": {},
            "status": {}
        });
        let widgets = snapshot_widgets_v1(&value, |id| id == "@local/aevora-workspace").unwrap();
        assert_eq!(widgets.len(), 1);
        assert!(widgets.contains_key(&WidgetId::from("@local/aevora-workspace")));
        assert!(!widgets.contains_key(&WidgetId::from("@seelen/weg")));
        assert!(!widgets.contains_key(&WidgetId::from("@seelen/fancy-toolbar")));
    }

    #[test]
    fn resize_snaps_edges_and_keeps_minimum_size() {
        let resizing = rect(100, 100, 300, 220);
        let other = rect(500, 100, 700, 220);
        let bounds = rect(0, 0, 1920, 1080);
        // Right-bottom handle (index 4): right edge 497 snaps to 500.
        let (resized, guides) = snap_resize(&resizing, 4, 197, 0, &[other], &bounds);
        assert_eq!(resized, rect(100, 100, 500, 220));
        assert!(
            guides
                .iter()
                .any(|guide| guide.vertical && guide.pos == 500)
        );

        // Shrinking past the minimum clamps to MIN_WIDTH instead of inverting the rect.
        let (clamped, _) = snap_resize(&resizing, 4, -260, 0, &[], &bounds);
        assert_eq!(clamped.right - clamped.left, MIN_WIDTH);
        assert_eq!(clamped.left, 100);
        assert_eq!(clamped.right, 100 + MIN_WIDTH);
    }
}
