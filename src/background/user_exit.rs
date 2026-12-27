use std::sync::atomic::{AtomicU8, Ordering};

const IDLE: u8 = 0;
const WAITING: u8 = 1;
const COMPLETE: u8 = 2;

/// A user exit must acknowledge the request to stop the recovery service
/// before the background runtime is dropped. Repeated exit events must not
/// create multiple requests or prevent the final exit.
pub(super) struct ExitHandshake(AtomicU8);

impl ExitHandshake {
    pub(super) const fn new() -> Self {
        Self(AtomicU8::new(IDLE))
    }

    pub(super) fn begin(&self) -> bool {
        self.0
            .compare_exchange(IDLE, WAITING, Ordering::AcqRel, Ordering::Acquire)
            .is_ok()
    }

    pub(super) fn complete(&self) {
        self.0.store(COMPLETE, Ordering::Release);
    }

    pub(super) fn is_complete(&self) -> bool {
        self.0.load(Ordering::Acquire) == COMPLETE
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn repeated_user_exit_waits_for_one_service_stop_and_final_exit_is_allowed() {
        let exit = ExitHandshake::new();
        assert!(!exit.is_complete());
        assert!(exit.begin());
        assert!(!exit.begin());
        assert!(!exit.is_complete());
        exit.complete();
        assert!(exit.is_complete());
        assert!(!exit.begin());
    }
}
