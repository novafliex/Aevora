use std::{
    sync::{
        Arc,
        atomic::{AtomicBool, AtomicU8, AtomicU64, Ordering},
    },
    time::Duration,
};

use seelen_core::{
    state::{Widget, WidgetInstanceMode, WidgetPreset, WidgetStatus},
    system_state::WindowHandle,
};
use tauri::{Emitter, Listener, Manager};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use uuid::Uuid;

use crate::{
    app::get_app_handle,
    error::ResultLogExt,
    get_tokio_handle,
    platform::hook::{HookManager, WindowEvent},
    resources::RESOURCES,
    state::FULL_STATE,
    system_modules::monitors::MonitorManager,
    utils::lock_free::SyncHashMap,
    widgets::{
        WidgetWebviewLabel, flush_pending_trigger,
        manager::{GAME_MODE_ACTIVE, WIDGET_MANAGER},
        notify_widget_statuses_change,
        webview::{self, WidgetWebview},
    },
};

pub enum PodSource {
    Static,
    Runtime,
}

const LIVENESS_PROVE_INTERVAL: Duration = Duration::from_secs(5);
/// Desktop widgets are always visible and never lazy; pinging them every 5 s only keeps the
/// shared WebView2 renderer awake. They still get recovered, just with a lower probe rate.
const DESKTOP_LIVENESS_PROVE_INTERVAL: Duration = Duration::from_secs(30);
const LIVENESS_PROVE_WAIT_TIMEOUT: Duration = Duration::from_secs(3);
const LIVENESS_PROVE_MAX_RETRIES: u8 = 5;
// A webview still on its first mount (cold WebView2 profile, slow devices) does not answer
// pings yet; reloading it would only restart the mount. Missed pings are ignored meanwhile.
const LIVENESS_MOUNT_GRACE_PERIOD: Duration = Duration::from_secs(60);
// Grace period after session resume or soft_restart to let the webview finish reloading.
const LIVENESS_RELOAD_GRACE_PERIOD: Duration = Duration::from_secs(10);
/// Identifies a pod among the ones that shared its label over time.
static NEXT_POD_ID: AtomicU64 = AtomicU64::new(0);

pub struct WidgetDeployment {
    pub definition: Arc<Widget>,
    pub pods: SyncHashMap<WidgetWebviewLabel, WidgetPod>,
}

impl WidgetDeployment {
    pub fn new(definition: Arc<Widget>) -> Self {
        log::trace!("Registering widget: {}", definition.id);
        Self {
            definition,
            pods: SyncHashMap::new(),
        }
    }

    /// Will revaluate all widget instances and remove or add them based on current user settings
    pub fn reconcile(&self) {
        match self.definition.instances {
            WidgetInstanceMode::Single => {
                if self.pods.is_empty() {
                    let label = WidgetWebviewLabel::new(&self.definition.id, None, None);
                    let instance = WidgetPod::create(label, None, PodSource::Static);
                    self.pods.upsert(instance.label.clone(), instance);
                }
            }
            WidgetInstanceMode::Multiple => {
                let nil_id = Uuid::nil();
                if !self.definition.lazy && self.pods.is_empty() {
                    let label = WidgetWebviewLabel::new(&self.definition.id, None, Some(&nil_id));
                    let instance = WidgetPod::create(label, None, PodSource::Static);
                    self.pods.upsert(instance.label.clone(), instance);
                }

                let replicas_ids = FULL_STATE
                    .load()
                    .get_widget_instances_ids(&self.definition.id);

                // Remove deleted static instances; runtime pods are never evicted by reconcile.
                self.pods.retain(|(label, pod)| {
                    if matches!(pod.source, PodSource::Runtime) {
                        return true;
                    }
                    let instance_id = label.instance_id.expect("Missing instance id");
                    instance_id == nil_id || replicas_ids.contains(&instance_id)
                });

                // Add new instances
                for replica_id in replicas_ids {
                    if !self
                        .pods
                        .any(|(label, _)| label.instance_id == Some(replica_id))
                    {
                        let label =
                            WidgetWebviewLabel::new(&self.definition.id, None, Some(&replica_id));
                        let instance = WidgetPod::create(label, None, PodSource::Static);
                        self.pods.upsert(instance.label.clone(), instance);
                    }
                }
            }
            WidgetInstanceMode::ReplicaByMonitor => {
                let configs = FULL_STATE.load();
                let connected_ids = MonitorManager::instance().get_cached_ids();

                // Remove disabled or disconnected instances
                self.pods.retain(|(label, _)| {
                    let monitor_id = label.monitor_id.as_ref().expect("Missing monitor id");
                    connected_ids.contains(monitor_id)
                        && configs.is_widget_enable_on_monitor(&self.definition.id, monitor_id)
                });

                // Add new/enabled instances
                for monitor_id in connected_ids {
                    if self
                        .pods
                        .any(|(label, _)| label.monitor_id.as_ref() == Some(&monitor_id))
                    {
                        continue;
                    }

                    if !configs.is_widget_enable_on_monitor(&self.definition.id, &monitor_id) {
                        continue;
                    }

                    let label =
                        WidgetWebviewLabel::new(&self.definition.id, Some(&monitor_id), None);
                    let instance = WidgetPod::create(label, None, PodSource::Static);
                    self.pods.upsert(instance.label.clone(), instance);
                }
            }
        }
    }

    /// The returned creations must be executed after releasing the registry locks.
    #[must_use]
    pub fn start_all_webviews(&self) -> Vec<WebviewCreation> {
        let mut creations = Vec::new();
        self.pods.for_each(|(_k, pod)| {
            creations.extend(pod.run(&self.definition));
        });
        creations
    }

    /// The returned creation must be executed after releasing the registry locks.
    #[must_use]
    pub fn start_webview(&self, label: &WidgetWebviewLabel) -> Option<WebviewCreation> {
        self.pods
            .get(label, |pod| pod.run(&self.definition))
            .flatten()
    }

    pub fn create_runtime_instance(&self, instance_id: &Uuid, owner_hwnd: Option<WindowHandle>) {
        let label = WidgetWebviewLabel::new(&self.definition.id, None, Some(instance_id));
        let instance = WidgetPod::create(label, owner_hwnd, PodSource::Runtime);
        self.pods.upsert(instance.label.clone(), instance);
    }

    pub fn kill_pod(&self, label: &WidgetWebviewLabel) {
        self.pods.remove(label);
    }
}

pub struct WidgetPod {
    pub label: WidgetWebviewLabel,
    pub source: PodSource,
    id: u64,

    window: Option<WidgetWebview>,
    _status: WidgetStatus,
    owner_hwnd: Option<WindowHandle>,

    live: Arc<tokio::sync::Notify>,
    liveness_prove_handle: Option<tokio::task::JoinHandle<()>>,
    memory_visibility_subscription: Option<String>,
    retries: Arc<AtomicU8>,
}

impl WidgetPod {
    fn create(
        label: WidgetWebviewLabel,
        owner_hwnd: Option<WindowHandle>,
        source: PodSource,
    ) -> Self {
        Self {
            label,
            source,
            id: NEXT_POD_ID.fetch_add(1, Ordering::Relaxed),
            window: None,
            _status: WidgetStatus::Pending,
            owner_hwnd,
            live: Arc::new(tokio::sync::Notify::new()),
            liveness_prove_handle: None,
            memory_visibility_subscription: None,
            retries: Arc::new(AtomicU8::new(0)),
        }
    }

    pub(super) fn identity(&self) -> u64 {
        self.id
    }

    pub fn status(&self) -> &WidgetStatus {
        &self._status
    }

    pub fn hwnd(&self) -> Option<WindowHandle> {
        webview::native_window(&self.window.as_ref()?.0)
            .ok()
            .map(|window| window.handle())
    }

    pub fn set_status(&mut self, status: WidgetStatus) {
        log::trace!(target: &self.label.decoded, "status changed to: {status:?}");
        self._status = status;
        notify_widget_statuses_change();
    }

    pub fn is_ready(&self) -> bool {
        self.window.is_some() && self.status() == &WidgetStatus::Ready
    }

    /// Marks the pod as restarting and returns the webview handle to reload. The reload itself
    /// must run after the registry locks are released: it hops to the main thread and, while a
    /// session is resuming, can stall there long enough to block every other widget operation.
    #[must_use]
    pub fn begin_soft_restart(&mut self) -> Option<tauri::WebviewWindow> {
        if self.window.is_none() {
            // Pod was never started; leave it in Pending so run() can initialize it.
            return None;
        }
        self.set_status(WidgetStatus::Restarting);
        self.window.as_ref().map(|window| window.handle())
    }

    /// Reloads the pod's webview after releasing the registry locks (see `begin_soft_restart`).
    pub fn request_soft_restart(label: &WidgetWebviewLabel) {
        let webview = WIDGET_MANAGER
            .deployments
            .get(&label.widget_id, |deployment| {
                deployment
                    .pods
                    .get(label, |pod| pod.begin_soft_restart())
                    .flatten()
            })
            .flatten();
        if let Some(webview) = webview {
            webview.reload().log_error();
        }
    }

    /// Marks the pod as being created. The webview itself is built by the returned
    /// [`WebviewCreation`], outside the registry locks: building a WebView2 can take seconds on
    /// a cold start, and holding the locks meanwhile blocks (or times out) every other widget
    /// operation.
    fn run(&mut self, definition: &Arc<Widget>) -> Option<WebviewCreation> {
        if self.status() != &WidgetStatus::Pending {
            return None;
        }

        self.set_status(WidgetStatus::Creating);
        Some(WebviewCreation {
            definition: definition.clone(),
            label: self.label.clone(),
            owner_hwnd: self.owner_hwnd,
            pod_id: self.id,
        })
    }

    /// Returns whether the pod is ready to receive triggers.
    fn attach(&mut self, window: WidgetWebview) -> bool {
        self.window = Some(window);
        // The webview can report its status before it gets attached here.
        if self.status() == &WidgetStatus::Creating {
            self.set_status(WidgetStatus::Mounting);
        } else {
            notify_widget_statuses_change();
        }
        self.start_liveness_prove();
        self.track_idle_memory();
        self.is_ready()
    }

    /// Keep frequently accessed desktop widgets responsive. Other hidden widgets
    /// can ask WebView2 to use less memory without suspending their scripts.
    fn track_idle_memory(&mut self) {
        let widget_id = self.label.widget_id.as_str();
        if !widget_id.starts_with("@seelen/")
            || matches!(widget_id, "@seelen/weg" | "@seelen/fancy-toolbar" | "@seelen/flyouts"
                | "@seelen/task-switcher" | "@seelen/window-manager" | "@seelen/wallpaper-manager")
        {
            return;
        }
        let Some(window) = &self.window else { return };
        let Some(hwnd) = self.hwnd() else { return };
        let webview = window.handle();
        let initial_low = !webview.is_visible().unwrap_or(true);
        let low = AtomicBool::new(initial_low);
        webview::set_idle_memory_target(&webview, initial_low);
        self.memory_visibility_subscription = Some(HookManager::subscribe(move |(event, origin)| {
            if origin.handle() != hwnd
                || !matches!(event, WindowEvent::Shown | WindowEvent::Hidden)
            {
                return;
            }
            let next = !origin.is_visible();
            if low.swap(next, Ordering::AcqRel) != next {
                webview::set_idle_memory_target(&webview, next);
            }
        }));
    }

    fn start_liveness_prove(&mut self) {
        if let Some(window) = &self.window {
            let live = self.live.clone();
            window.0.listen("internal::liveness-pong", move |_event| {
                live.notify_waiters();
            });
        }

        let live = self.live.clone();
        let label = self.label.clone();
        let retries = self.retries.clone();
        let is_desktop = RESOURCES
            .widgets
            .read_sync(&self.label.widget_id, |_, widget| {
                widget.preset == WidgetPreset::Desktop
            })
            .unwrap_or(false);

        let handle = get_tokio_handle().spawn(async move {
            let app = get_app_handle();
            let mut was_suspended = false;
            let mount_deadline = tokio::time::Instant::now() + LIVENESS_MOUNT_GRACE_PERIOD;
            let prove_interval = if is_desktop {
                DESKTOP_LIVENESS_PROVE_INTERVAL
            } else {
                LIVENESS_PROVE_INTERVAL
            };

            loop {
                tokio::time::sleep(prove_interval).await;
                if !crate::platform::session::is_interactive() {
                    was_suspended = true;
                    continue;
                }

                // After session resume, reset state and wait for webview to finish reloading.
                if was_suspended {
                    was_suspended = false;
                    retries.store(0, Ordering::SeqCst);
                    tokio::time::sleep(LIVENESS_RELOAD_GRACE_PERIOD).await;
                    continue;
                }

                // `notify_waiters` only wakes futures that already exist: create it before the
                // ping so a fast pong is not lost.
                let pong = live.notified();
                // Hidden WebViews do not need a liveness round-trip every 5 s; that ping kept
                // idle WebView2 renderers and their timers awake. Check visibility first.
                let visible = app
                    .get_webview_window(&label.raw)
                    .and_then(|window| window.is_visible().ok())
                    .unwrap_or(false);
                if !visible {
                    continue;
                }
                let _ = app.emit_to(&label.raw, "internal::liveness-ping", ());

                tokio::select! {
                    _ = pong => {
                        // Widget is healthy: reset consecutive failure counter.
                        retries.store(0, Ordering::SeqCst);
                    }
                    _ = tokio::time::sleep(LIVENESS_PROVE_WAIT_TIMEOUT) => {
                        if tokio::time::Instant::now() < mount_deadline && is_mounting(&label) {
                            log::debug!("Liveness ping missed during the initial mount of {label}");
                            continue;
                        }

                        let attempt = retries.fetch_add(1, Ordering::SeqCst);
                        log::warn!("Liveness prove failed for {label} (attempt {}/{LIVENESS_PROVE_MAX_RETRIES}), reloading webview.", attempt + 1);

                        if attempt < LIVENESS_PROVE_MAX_RETRIES {
                            WidgetPod::request_soft_restart(&label);
                        } else {
                            log::error!("Liveness prove failed for {label} too many times, giving up.");
                            let lang = rust_i18n::locale();
                            let widget_name = RESOURCES
                                .widgets
                                .read_async(&label.widget_id, |_, w| {
                                    w.metadata.display_name.get(&lang).to_string()
                                })
                                .await
                                .unwrap_or_else(|| label.widget_id.to_string());
                            app.dialog()
                                .message(t!("widget_liveness.failed_description", widget_name = widget_name))
                                .title(t!("widget_liveness.failed_title"))
                                .kind(MessageDialogKind::Error)
                                .buttons(MessageDialogButtons::Ok)
                                .show(|_| {});
                            break;
                        }
                    }
                }
            }
        });

        self.liveness_prove_handle = Some(handle);
    }
}

impl Drop for WidgetPod {
    fn drop(&mut self) {
        log::trace!(target: &self.label.decoded, "dropped");
        if let Some(handle) = self.liveness_prove_handle.take() {
            handle.abort();
        }
        if let Some(id) = self.memory_visibility_subscription.take() {
            HookManager::unsubscribe(&id);
        }
        // Request stale-action cleanup without ever taking the pending lock
        // here, because the deployment/pod registry may still be locked.
        super::schedule_widget_actions();
        notify_widget_statuses_change();
    }
}

/// A webview build requested by [`WidgetPod::run`], executed without holding any lock.
pub struct WebviewCreation {
    definition: Arc<Widget>,
    label: WidgetWebviewLabel,
    owner_hwnd: Option<WindowHandle>,
    pod_id: u64,
}

impl WebviewCreation {
    pub fn execute(self) {
        // A prior creation may take seconds. Skip queued work whose pod was
        // disabled, replaced or cleared during that interval.
        if self.with_pod(|_| ()).is_none() {
            return;
        }
        let window = match WidgetWebview::create(&self.definition, &self.label, self.owner_hwnd) {
            Ok(window) => window,
            Err(err) => {
                log::error!("Failed to create webview {}: {err}", self.label);
                self.with_pod(|pod| pod.set_status(WidgetStatus::CrashedOnCreation));
                super::schedule_widget_actions();
                return;
            }
        };

        watch_destruction(&window, self.label.clone(), self.pod_id);
        if self.definition.debug {
            window.0.open_devtools();
        }

        let mut window = Some(window);
        let ready = self.with_pod(|pod| pod.attach(window.take().expect("window already taken")));
        // The pod was removed or replaced while its webview was being built: the orphan
        // window is destroyed here, outside the registry locks.
        drop(window);

        if ready == Some(true) {
            flush_pending_trigger(&self.label);
        }
    }

    /// Runs `f` only if the pod that requested this creation still exists.
    fn with_pod<T>(&self, f: impl FnOnce(&mut WidgetPod) -> T) -> Option<T> {
        WIDGET_MANAGER
            .deployments
            .get(&self.label.widget_id, |deploy| {
                deploy
                    .pods
                    .get(&self.label, |pod| (pod.id == self.pod_id).then(|| f(pod)))
                    .flatten()
            })
            .flatten()
    }
}

fn watch_destruction(window: &WidgetWebview, label: WidgetWebviewLabel, pod_id: u64) {
    window.0.on_window_event(move |event| {
        if let tauri::WindowEvent::Destroyed = event {
            // Defer window creation off the UI message-loop thread.
            // Calling start_all_webviews() (→ WidgetWebview::create → builder.build)
            // synchronously here triggers a re-entrant ZwUserDestroyWindow while the
            // message pump is still inside the destruction handler, which causes the
            // APPLICATION_HANG_ENDTASK_HungThreadIsIdle crash.
            let label = label.clone();
            std::thread::spawn(move || {
                let creations = WIDGET_MANAGER
                    .deployments
                    .get(&label.widget_id, |deploy| {
                        // A newer pod already owns this label: the window was an older one's.
                        if deploy
                            .pods
                            .get(&label, |pod| pod.id != pod_id)
                            .unwrap_or(false)
                        {
                            return Vec::new();
                        }
                        deploy.kill_pod(&label);
                        deploy.reconcile();
                        // suspend_all() destroys every widget when game mode starts; respawning
                        // here would bring them back on top of the game. resume_all() starts
                        // them again once game mode ends.
                        if deploy.definition.lazy || GAME_MODE_ACTIVE.load(Ordering::Acquire) {
                            return Vec::new();
                        }
                        deploy.start_all_webviews()
                    })
                    .unwrap_or_default();
                for creation in creations {
                    creation.execute();
                }
            });
        }
    });
}

fn is_mounting(label: &WidgetWebviewLabel) -> bool {
    WIDGET_MANAGER
        .deployments
        .get(&label.widget_id, |deploy| {
            deploy
                .pods
                .get(label, |pod| pod.status() == &WidgetStatus::Mounting)
        })
        .flatten()
        .unwrap_or(false)
}
