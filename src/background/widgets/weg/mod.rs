pub mod cli;
pub mod handler;
mod request_gate;
#[cfg(windows)]
mod windows;

#[cfg(windows)]
use self::windows as imp;

use seelen_core::state::WegItemData;
use slu_ipc::messages::SvcAction;

use crate::{
    cli::ServicePipe,
    error::{Result, ResultLogExt},
    platform::monitor::Monitor,
    state::FULL_STATE,
    utils::coalesced_worker::CoalescedWorker,
};

pub struct SeelenWeg {}

static TASKBAR_GATE: request_gate::TaskbarRequestGate = request_gate::TaskbarRequestGate::new();
static HIDE_REQUESTS: CoalescedWorker = CoalescedWorker::new(
    "SLU - Native taskbar hide",
    || SeelenWeg::hide_native_taskbar().log_error(),
    || log::error!("Native taskbar hide worker panicked"),
);

impl SeelenWeg {
    #[allow(dead_code)]
    pub fn get_weg_size_on_monitor(monitor: &Monitor) -> Result<i32> {
        let state = FULL_STATE.load();
        let settings: &seelen_core::state::SeelenWegSettings = &state.settings.by_widget.weg;
        let total_size = (settings.total_size() as f64 * monitor.scale_factor()?) as i32;
        Ok(total_size)
    }

    // ====================
    // TASKBAR HIDDEN LOGIC
    // ====================
    //
    // The actual hide/restore of the native taskbar is performed by the service
    // (see src/service/shutdown.rs), which owns the "was it hidden" flag so it can
    // safely restore on shutdown even if the main app crashes. This app only
    // requests the action via IPC.

    pub(crate) fn should_hide_native_taskbar() -> bool {
        crate::aevora_tray::is_aevora_desktop_active() && FULL_STATE.load().is_weg_enabled()
    }

    /// Acknowledges the hide intent at the service before attaching the
    /// Explorer guard. The service owns the asynchronous native hide pass.
    pub fn hide_native_taskbar() -> Result<()> {
        TASKBAR_GATE.hide_if(
            Self::should_hide_native_taskbar,
            || ServicePipe::request_sync(SvcAction::HideNativeTaskbar),
            || {
                #[cfg(windows)]
                imp::attach_taskbar_guard();
            },
        )?;
        Ok(())
    }

    /// Raw shell and settings notifications must not block the event loop on
    /// service IPC; burst events request only the newest visibility intent.
    pub fn queue_native_taskbar_hide() {
        if let Err(error) = HIDE_REQUESTS.request() {
            log::error!("Failed to schedule native taskbar hide: {error}");
        }
    }

    pub(crate) fn restore_taskbar_if_desired() -> Result<()> {
        TASKBAR_GATE.restore_if(Self::should_hide_native_taskbar, || {
            ServicePipe::request_sync(SvcAction::RestoreNativeTaskbar)
        })?;
        Ok(())
    }

    pub fn restore_native_taskbar() -> Result<()> {
        if Self::should_hide_native_taskbar() {
            return Ok(());
        }
        // Do not hold the service request gate while waiting for the guard
        // worker: an older detach retry can also request a guarded restore.
        #[cfg(windows)]
        let guard = imp::detach_taskbar_guard();
        #[cfg(not(windows))]
        let guard: Result<()> = Ok(());
        let restored = Self::restore_taskbar_if_desired();
        if Self::should_hide_native_taskbar() {
            Self::queue_native_taskbar_hide();
        }
        match (guard, restored) {
            (Ok(()), Ok(())) => Ok(()),
            (Err(guard), Err(service)) => Err(format!(
                "Taskbar guard detach failed: {guard}; service restore failed: {service}"
            )
            .into()),
            (Err(error), _) | (_, Err(error)) => Err(error),
        }
    }

    /// Hides the native taskbars again when explorer recreates them (explorer restart, display
    /// changes): they can be created already visible, without a later show event.
    pub fn listen_for_taskbar_changes() {
        #[cfg(windows)]
        imp::on_native_taskbars_recreated(|| {
            if FULL_STATE.load().is_weg_enabled() && crate::aevora_tray::is_aevora_desktop_active()
            {
                Self::queue_native_taskbar_hide();
            }
        });
    }

    /// Apps pinned to the native taskbar of the OS, used to import them on the first run.
    pub fn native_pinned_apps() -> Result<Vec<WegItemData>> {
        imp::native_pinned_apps()
    }
}
