use std::sync::atomic::{AtomicBool, Ordering};

/// Shared by the request producer and the wallpaper worker. Once shutdown
/// starts, no queued Set may run after the original wallpaper is restored.
#[derive(Default)]
pub(super) struct StopGate(AtomicBool);

impl StopGate {
    pub(super) fn stop(&self) {
        self.0.store(true, Ordering::SeqCst);
    }

    pub(super) fn permits_set(&self) -> bool {
        !self.0.load(Ordering::SeqCst)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn stop_invalidates_a_set_that_was_queued_before_shutdown() {
        let gate = std::sync::Arc::new(StopGate::default());
        let worker = gate.clone();
        assert!(gate.permits_set());
        gate.stop();
        assert!(!worker.permits_set());
        assert!(!gate.permits_set());
        gate.stop();
        assert!(!worker.permits_set());
    }
}
