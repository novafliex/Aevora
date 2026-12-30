use std::sync::{
    LazyLock, Mutex,
    atomic::{AtomicBool, Ordering},
};

use seelen_core::{
    resource::WidgetId,
    state::{WidgetLoader, WidgetStatus},
    system_state::PowerMode,
};

use crate::{
    error::{Result, ResultLogExt},
    resources::RESOURCES,
    state::FULL_STATE,
    system_modules::{
        monitors::MonitorManager,
        power::{PowerEvent, PowerManager},
    },
    utils::{coalesced_worker::CoalescedWorker, lock_free::SyncHashMap},
    widgets::{
        WidgetWebviewLabel,
        loader::{WebviewCreation, WidgetDeployment},
    },
};

pub static WIDGET_MANAGER: LazyLock<WidgetManager> = LazyLock::new(WidgetManager::create);
pub static GAME_MODE_ACTIVE: AtomicBool = AtomicBool::new(false);

static RECONCILE_WORKER: CoalescedWorker =
    CoalescedWorker::new("SLU - Widget reconciliation", reconcile_webviews, || {
        log::error!("Widget reconciliation worker panicked")
    });

pub struct WidgetManager {
    /// group of widgets instances by widget resource id
    pub deployments: SyncHashMap<WidgetId, WidgetDeployment>,
    registry_update_gate: Mutex<()>,
}

impl WidgetManager {
    fn create() -> Self {
        let sub_id = MonitorManager::subscribe(|_event| {
            WIDGET_MANAGER.reconcile().log_error();
        });
        MonitorManager::set_event_handler_priority(&sub_id, 1);

        PowerManager::subscribe(|event| {
            if let PowerEvent::ModeChanged { mode } = event
                && FULL_STATE.load().settings.suspend_on_game_mode
            {
                // The tray-resident (Windows desktop) mode suspends widgets on its own;
                // power-driven resumes must not bring the Aevora desktop back on their own.
                if !crate::aevora_tray::is_aevora_desktop_active() {
                    return;
                }
                match mode {
                    PowerMode::GameMode => WIDGET_MANAGER.suspend_all(),
                    _ => WIDGET_MANAGER.resume_all().log_error(),
                }
            }
        });
        // events are only emitted once the manager exists
        PowerManager::instance();

        Self {
            deployments: SyncHashMap::new(),
            registry_update_gate: Mutex::new(()),
        }
    }

    pub fn set_status(&self, label: &WidgetWebviewLabel, status: WidgetStatus) {
        self.deployments.get(&label.widget_id, |deploy| {
            deploy.pods.get(label, |instance| {
                instance.set_status(status);
            });
        });
    }

    pub fn suspend_all(&self) {
        GAME_MODE_ACTIVE.store(true, Ordering::Release);
        crate::native_ui::set_visibility(crate::widgets::aevora_engine::Visibility::Fullscreen)
            .log_error();
        self.deployments.for_each(|(_, deploy)| {
            deploy.pods.clear();
        });
    }

    pub fn resume_all(&self) -> Result<()> {
        GAME_MODE_ACTIVE.store(false, Ordering::Release);
        crate::native_ui::set_visibility(crate::widgets::aevora_engine::Visibility::Visible)
            .log_error();
        self.reconcile()
    }

    pub fn reconcile(&self) -> Result<()> {
        // Registration remains synchronous for immediate widget triggers. Make
        // its settings read and registry changes one ordered operation.
        {
            let _guard = self
                .registry_update_gate
                .lock()
                .unwrap_or_else(|error| error.into_inner());
            self.deployments
                .retain(|(key, _)| RESOURCES.widgets.contains_sync(key));

            let mut filtered = Vec::new();
            RESOURCES.widgets.iter_sync(|k, w| {
                if w.loader != WidgetLoader::Legacy {
                    filtered.push((k.clone(), w.clone()));
                }
                true
            });

            let state = FULL_STATE.load();
            for (id, widget) in filtered {
                if crate::native_ui::should_suppress_legacy_widget(&id.to_string())
                    || !state.is_widget_enabled(&id)
                {
                    self.deployments.remove(&id);
                    continue;
                }
                self.deployments
                    .get_or_insert(id, || WidgetDeployment::new(widget), |_| ());
            }
        }

        // Build WebView2 instances outside registry locks. Burst settings /
        // monitor notifications share one transient worker and one pending pass.
        RECONCILE_WORKER.request()?;
        Ok(())
    }
}

fn reconcile_webviews() {
    // Only warm the single-instance popups linked from this user's toolbar.
    // Keep their lazy preset so they start hidden and can still expire on idle.
    let toolbar = crate::state::TOOLBAR_ITEMS_MANAGER.get();
    let enabled = FULL_STATE
        .load()
        .is_widget_enabled(&WidgetId::known_toolbar());
    let reconcile = |deployment: &WidgetDeployment| -> Vec<WebviewCreation> {
        deployment.reconcile();
        if GAME_MODE_ACTIVE.load(Ordering::Acquire) {
            return Vec::new();
        }
        if deployment.definition.lazy
            && !(enabled
                && toolbar
                    .left
                    .iter()
                    .chain(&toolbar.center)
                    .chain(&toolbar.right)
                    .any(|item| {
                        let seelen_core::state::ToolbarItem2::Plugin(plugin) = item else {
                            return false;
                        };
                        matches!(
                            (plugin.as_str(), deployment.definition.id.as_str()),
                            ("@seelen/tb-network-popup", "@seelen/network-popup")
                                | ("@seelen/tb-media-popup", "@seelen/media-popup")
                                | ("@seelen/tb-system-tray", "@seelen/system-tray")
                                | (
                                    "@default/power" | "@seelen/tb-quick-settings",
                                    "@seelen/quick-settings"
                                )
                        )
                    }))
        {
            return Vec::new();
        }
        deployment.start_all_webviews()
    };

    // More visual widgets load first, and are not scanned again below.
    let priorities = [
        WidgetId::known_wall(),
        WidgetId::known_toolbar(),
        WidgetId::known_weg(),
    ];
    for priority in &priorities {
        let creations = WIDGET_MANAGER
            .deployments
            .get(priority, |deployment| reconcile(deployment))
            .unwrap_or_default();
        for creation in creations {
            creation.execute();
        }
    }

    let mut creations = Vec::new();
    WIDGET_MANAGER.deployments.for_each(|(id, deployment)| {
        if !priorities.contains(id) {
            creations.extend(reconcile(deployment));
        }
    });
    for creation in creations {
        creation.execute();
    }
}
