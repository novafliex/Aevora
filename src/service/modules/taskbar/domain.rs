use std::sync::atomic::{AtomicBool, Ordering};

use crate::error::Result;

/// OS contract of the taskbar module.
pub trait TaskbarSystem: Sized + Send + Sync {
    /// Builds the native struct. Never fails: no OS calls here.
    fn create() -> Self;

    /// Hides the native taskbars that are shown right now (one check of a hide pass).
    ///
    /// - `may_move_focus`: whether it may move the focus out of a focused taskbar, which keeps
    ///   it shown. Expensive, so it is only allowed until it was done once in the pass.
    /// - `still_hidden`: re-checked after slow steps, nothing is hidden once it returns `false`
    ///   (a restore arrived meanwhile).
    ///
    /// Returns whether the focus was moved.
    fn hide<F>(&self, may_move_focus: bool, still_hidden: F) -> Result<bool>
    where
        F: Fn() -> bool;

    /// Shows the native taskbars again and restores the native state observed before hiding.
    fn restore(&self) -> Result<()>;

    /// Persisted recovery from an interrupted service instance in this logon.
    fn has_recovery(&self) -> Result<bool> {
        Ok(false)
    }
}

/// Separates the requested visibility from the obligation to undo changes made
/// to the native shell. All transitions are serialized by the manager's signal
/// mutex; the hide worker may read the desired visibility without taking it.
#[derive(Default)]
pub struct TaskbarIntent {
    hidden: AtomicBool,
    restore_pending: AtomicBool,
    stopping: AtomicBool,
}

impl TaskbarIntent {
    pub fn request_hide(&self) -> bool {
        if self.stopping.load(Ordering::SeqCst) {
            return false;
        }
        self.restore_pending.store(true, Ordering::SeqCst);
        self.hidden.store(true, Ordering::SeqCst);
        true
    }

    pub fn stop(&self) {
        self.stopping.store(true, Ordering::SeqCst);
        self.hidden.store(false, Ordering::SeqCst);
    }

    pub fn request_restore(&self) -> bool {
        self.hidden.store(false, Ordering::SeqCst);
        self.needs_restore()
    }

    pub fn is_hidden(&self) -> bool {
        self.hidden.load(Ordering::SeqCst)
    }

    pub fn needs_restore(&self) -> bool {
        self.restore_pending.load(Ordering::SeqCst)
    }

    /// Only a successful restore clears the obligation, and a newer hide
    /// request must not lose its own future restore.
    pub fn finish_restore(&self) {
        if !self.is_hidden() {
            self.restore_pending.store(false, Ordering::SeqCst);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::TaskbarIntent;

    #[test]
    fn failed_restore_remains_retryable() {
        let state = TaskbarIntent::default();
        assert!(!state.request_restore());
        state.request_hide();
        assert!(state.is_hidden());
        assert!(state.request_restore());
        assert!(!state.is_hidden());
        // Simulate a platform error: do not call finish_restore.
        assert!(state.request_restore());
        state.finish_restore();
        assert!(!state.request_restore());
    }

    #[test]
    fn shutdown_blocks_new_hide_without_discarding_pending_restore() {
        let state = TaskbarIntent::default();
        assert!(state.request_hide());
        state.stop();
        assert!(!state.request_hide());
        assert!(!state.is_hidden());
        assert!(state.request_restore());
        state.finish_restore();
        assert!(!state.needs_restore());
        assert!(!state.request_hide());
    }

    #[test]
    fn new_hide_during_restore_preserves_restore_obligation() {
        let state = TaskbarIntent::default();
        state.request_hide();
        assert!(state.request_restore());
        state.request_hide();
        state.finish_restore();
        assert!(state.is_hidden());
        assert!(state.request_restore());
        state.finish_restore();
        assert!(!state.needs_restore());
    }
}
