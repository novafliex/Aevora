#[cfg(windows)]
mod recovery;
#[cfg(windows)]
mod windows;

use std::{
    sync::{Condvar, LazyLock, Mutex},
    time::Duration,
};

use crate::error::Result;

use super::domain::{TaskbarIntent, TaskbarSystem};

#[cfg(windows)]
type Platform = windows::WindowsTaskbar;
#[cfg(windows)]
pub type TaskbarManager = TaskbarManagerInner<Platform>;

/// Delay before each check of a hide pass. The first checks are close together because the OS
/// shell usually re-shows the taskbar right after it is hidden; the last ones are spaced out to
/// catch it re-showing later (after its own startup, display changes, etc.). Checks are cheap:
/// they only act on taskbars that are shown.
const HIDE_PASS_DELAYS_MS: [u64; 14] =
    [0, 50, 50, 50, 50, 50, 50, 50, 50, 50, 250, 500, 1000, 2000];

pub struct TaskbarManagerInner<P: TaskbarSystem> {
    platform: P,
    /// Separates desired visibility from the obligation to restore native state.
    intent: TaskbarIntent,
    /// Serialize native hide/restore operations so a slow hide cannot modify the
    /// shell after a completed restore.
    platform_operation: Mutex<()>,
    /// Signals the hide worker to wake immediately on a new hide or restore request.
    hide_signal: (Mutex<HideWorkerState>, Condvar),
}

#[cfg(windows)]
impl TaskbarManagerInner<Platform> {
    pub fn instance() -> &'static Self {
        static MANAGER: LazyLock<TaskbarManager> = LazyLock::new(TaskbarManager::create);
        &MANAGER
    }
}

impl<P: TaskbarSystem + 'static> TaskbarManagerInner<P> {
    fn create() -> Self {
        Self {
            platform: P::create(),
            intent: TaskbarIntent::default(),
            platform_operation: Mutex::new(()),
            hide_signal: (Mutex::new(HideWorkerState::default()), Condvar::new()),
        }
    }

    pub fn hide(&'static self) {
        let (lock, cvar) = &self.hide_signal;
        let mut state = lock.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
        if !self.intent.request_hide() {
            return;
        }
        state.requested = true;
        cvar.notify_one();
        if state.running {
            return;
        }
        state.running = true;
        drop(state);
        std::thread::spawn(move || self.run_hide_worker());
    }

    pub fn restore(&self) -> Result<()> {
        {
            let _guard = self
                .hide_signal
                .0
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            self.intent.request_restore();
            self.hide_signal.1.notify_one();
        }
        let _operation = self
            .platform_operation
            .lock()
            .unwrap_or_else(|p| p.into_inner());
        // A later hide request supersedes this restore. A concurrent successful
        // restore may already have discharged the pending obligation.
        if self.intent.is_hidden()
            || (!self.intent.needs_restore() && !self.platform.has_recovery()?)
        {
            return Ok(());
        }
        self.platform.restore()?;
        let _guard = self.hide_signal.0.lock().unwrap_or_else(|p| p.into_inner());
        self.intent.finish_restore();
        Ok(())
    }

    pub fn has_persisted_recovery(&self) -> Result<bool> {
        self.platform.has_recovery()
    }

    /// Last-chance restoration on orderly service exit. Block new hide requests
    /// and retry one transient failure, without an unbounded shutdown wait.
    pub fn stop_and_restore(&self) -> Result<()> {
        {
            let _guard = self.hide_signal.0.lock().unwrap_or_else(|p| p.into_inner());
            self.intent.stop();
            self.hide_signal.1.notify_one();
        }
        if let Err(error) = self.restore() {
            log::warn!(
                "Native taskbar restore failed during service shutdown; retrying: {error:?}"
            );
            std::thread::sleep(Duration::from_millis(150));
            self.restore()?;
        }
        Ok(())
    }

    fn is_hidden(&self) -> bool {
        self.intent.is_hidden()
    }

    fn run_hide_worker(&self) {
        let (lock, _) = &self.hide_signal;
        loop {
            {
                let mut state = lock.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
                if !state.requested || !self.is_hidden() {
                    state.requested = false;
                    state.running = false;
                    return;
                }
                state.requested = false;
            }
            self.run_hide_pass();
        }
    }

    fn run_hide_pass(&self) {
        let (lock, cvar) = &self.hide_signal;
        let mut focus_moved = false;
        let mut idx = 0;
        while idx < HIDE_PASS_DELAYS_MS.len() {
            let delay = HIDE_PASS_DELAYS_MS[idx];
            if delay > 0 {
                let state = lock.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
                let (mut state, _) = cvar
                    .wait_timeout_while(state, Duration::from_millis(delay), |s| {
                        !s.requested && self.is_hidden()
                    })
                    .unwrap_or_else(|poisoned| poisoned.into_inner());
                if !self.is_hidden() {
                    // restored meanwhile; a later hide request schedules a new pass
                    return;
                }
                if state.requested {
                    state.requested = false;
                    drop(state);
                    idx = 0;
                    focus_moved = false;
                    continue;
                }
            }
            let _operation = self
                .platform_operation
                .lock()
                .unwrap_or_else(|p| p.into_inner());
            if !self.is_hidden() {
                return;
            }
            match self.platform.hide(!focus_moved, || self.is_hidden()) {
                Ok(moved) => focus_moved |= moved,
                Err(err) => log::error!("Failed to hide the native taskbar: {err:?}"),
            }
            idx += 1;
        }
    }
}

#[derive(Debug, Default)]
struct HideWorkerState {
    requested: bool,
    running: bool,
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicUsize, Ordering};

    struct MockTaskbar {
        restore_calls: AtomicUsize,
        persisted: std::sync::atomic::AtomicBool,
    }

    impl TaskbarSystem for MockTaskbar {
        fn create() -> Self {
            Self {
                restore_calls: AtomicUsize::new(0),
                persisted: false.into(),
            }
        }

        fn hide<F>(&self, _may_move_focus: bool, _still_hidden: F) -> Result<bool>
        where
            F: Fn() -> bool,
        {
            Ok(false)
        }

        fn restore(&self) -> Result<()> {
            if self.restore_calls.fetch_add(1, Ordering::SeqCst) == 0 {
                Err("synthetic restore failure".into())
            } else {
                self.persisted.store(false, Ordering::SeqCst);
                Ok(())
            }
        }

        fn has_recovery(&self) -> Result<bool> {
            Ok(self.persisted.load(Ordering::SeqCst))
        }
    }

    #[test]
    fn a_new_manager_recovers_persisted_state_even_without_in_memory_hide_intent() {
        let manager = TaskbarManagerInner::<MockTaskbar>::create();
        manager.platform.persisted.store(true, Ordering::SeqCst);
        assert!(!manager.intent.needs_restore());
        assert!(manager.restore().is_err());
        assert!(manager.platform.persisted.load(Ordering::SeqCst));
        manager.restore().unwrap();
        manager.restore().unwrap();
        assert_eq!(manager.platform.restore_calls.load(Ordering::SeqCst), 2);
    }

    struct BlockingTaskbar {
        started: (Mutex<bool>, Condvar),
        release: (Mutex<bool>, Condvar),
        finished: std::sync::atomic::AtomicBool,
        restored: std::sync::atomic::AtomicBool,
    }

    impl TaskbarSystem for BlockingTaskbar {
        fn create() -> Self {
            Self {
                started: (Mutex::new(false), Condvar::new()),
                release: (Mutex::new(false), Condvar::new()),
                finished: false.into(),
                restored: false.into(),
            }
        }

        fn hide<F>(&self, _may_move_focus: bool, _still_hidden: F) -> Result<bool>
        where
            F: Fn() -> bool,
        {
            *self.started.0.lock().unwrap() = true;
            self.started.1.notify_one();
            let gate = self.release.0.lock().unwrap();
            let _gate = self.release.1.wait_while(gate, |open| !*open).unwrap();
            self.finished.store(true, Ordering::SeqCst);
            Ok(false)
        }

        fn restore(&self) -> Result<()> {
            if !self.finished.load(Ordering::SeqCst) {
                return Err("restore overlapped an in-flight native hide".into());
            }
            self.restored.store(true, Ordering::SeqCst);
            Ok(())
        }
    }

    #[test]
    fn native_restore_waits_until_the_in_flight_hide_stops() {
        let manager = TaskbarManagerInner::<BlockingTaskbar>::create();
        manager.intent.request_hide();
        std::thread::scope(|scope| {
            let hide = scope.spawn(|| manager.run_hide_pass());
            let start = manager.platform.started.0.lock().unwrap();
            let (start, _) = manager
                .platform
                .started
                .1
                .wait_timeout_while(start, Duration::from_secs(2), |started| !*started)
                .unwrap();
            let did_start = *start;
            drop(start);
            let restore = scope.spawn(|| manager.restore().unwrap());
            let deadline = std::time::Instant::now() + Duration::from_secs(2);
            while manager.is_hidden() && std::time::Instant::now() < deadline {
                std::thread::sleep(Duration::from_millis(1));
            }
            let restore_requested = !manager.is_hidden();
            let restore_before_release = manager.platform.restored.load(Ordering::SeqCst);
            // Always release the mock, even if a timing assertion would fail.
            *manager.platform.release.0.lock().unwrap() = true;
            manager.platform.release.1.notify_one();
            hide.join().unwrap();
            restore.join().unwrap();
            assert!(did_start && restore_requested);
            assert!(!restore_before_release);
            assert!(manager.platform.restored.load(Ordering::SeqCst));
        });
        assert!(!manager.intent.needs_restore());
    }

    #[test]
    fn shutdown_retries_once_and_rejects_later_hide_intent() {
        let manager = TaskbarManagerInner::<MockTaskbar>::create();
        assert!(manager.intent.request_hide());
        manager.stop_and_restore().unwrap();
        assert_eq!(manager.platform.restore_calls.load(Ordering::SeqCst), 2);
        assert!(!manager.intent.request_hide());
        assert!(!manager.intent.needs_restore());
    }

    #[test]
    fn unsuccessful_native_restore_is_retried_by_the_manager() {
        let manager = TaskbarManagerInner::<MockTaskbar>::create();
        // Request a restore only after a hide obligation exists.
        manager.restore().unwrap();
        assert_eq!(manager.platform.restore_calls.load(Ordering::SeqCst), 0);
        manager.intent.request_hide();
        assert!(manager.restore().is_err());
        assert!(!manager.is_hidden());
        manager.restore().unwrap();
        manager.restore().unwrap();
        assert_eq!(manager.platform.restore_calls.load(Ordering::SeqCst), 2);
    }
}
