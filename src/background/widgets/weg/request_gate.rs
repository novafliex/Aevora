//! Serialize acknowledged native taskbar intents and recheck the current
//! desktop/Dock desire inside the gate, not only in the event caller.
use std::sync::Mutex;

pub(super) struct TaskbarRequestGate(Mutex<()>);

impl TaskbarRequestGate {
    pub(super) const fn new() -> Self {
        Self(Mutex::new(()))
    }

    pub(super) fn hide_if<E>(
        &self,
        desired: impl Fn() -> bool,
        send: impl FnOnce() -> Result<(), E>,
        attach: impl FnOnce(),
    ) -> Result<bool, E> {
        let _guard = self.0.lock().unwrap_or_else(|error| error.into_inner());
        if !desired() {
            return Ok(false);
        }
        send()?;
        // The user can leave Aevora while a service acknowledgement is pending.
        if desired() {
            attach();
        }
        Ok(true)
    }

    pub(super) fn restore_if<E>(
        &self,
        desired_hidden: impl FnOnce() -> bool,
        send: impl FnOnce() -> Result<(), E>,
    ) -> Result<bool, E> {
        let _guard = self.0.lock().unwrap_or_else(|error| error.into_inner());
        if desired_hidden() {
            return Ok(false);
        }
        send()?;
        Ok(true)
    }
}

/// A detach completed after the caller stopped waiting. Reapply recovery
/// after the guard is gone rather than leaving the taskbar hidden.
pub(super) fn report_guard_detach(
    done: std::sync::mpsc::Sender<bool>,
    detached: bool,
    recover: impl FnOnce(),
) {
    if done.send(detached).is_err() && detached {
        recover();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{
        Arc, Barrier,
        atomic::{AtomicBool, Ordering},
    };

    #[test]
    fn slow_hide_then_mode_switch_orders_restore_and_skips_stale_guard_attach() {
        let gate = Arc::new(TaskbarRequestGate::new());
        let active = Arc::new(AtomicBool::new(true));
        let started = Barrier::new(2);
        let release = Barrier::new(2);
        let events = Mutex::new(vec![]);
        std::thread::scope(|scope| {
            scope.spawn(|| {
                gate.hide_if(
                    || active.load(Ordering::Acquire),
                    || {
                        events.lock().unwrap().push("hide");
                        started.wait();
                        release.wait();
                        Ok::<_, ()>(())
                    },
                    || panic!("stale hide must not attach guard"),
                )
                .unwrap();
            });
            started.wait();
            active.store(false, Ordering::Release);
            scope.spawn(|| {
                gate.restore_if(
                    || active.load(Ordering::Acquire),
                    || {
                        events.lock().unwrap().push("restore");
                        Ok::<_, ()>(())
                    },
                )
                .unwrap();
            });
            release.wait();
        });
        assert_eq!(*events.lock().unwrap(), vec!["hide", "restore"]);
    }

    #[test]
    fn stale_event_and_failed_hide_do_not_modify_guard() {
        let gate = TaskbarRequestGate::new();
        assert_eq!(
            gate.hide_if(|| false, || panic!("stale hide"), || panic!("stale attach")),
            Ok::<_, &str>(false)
        );
        assert_eq!(
            gate.hide_if(|| true, || Err("service error"), || panic!("failed hide")),
            Err("service error")
        );
        assert_eq!(
            gate.restore_if(|| true, || panic!("stale restore")),
            Ok::<_, &str>(false)
        );
    }
    #[test]
    fn late_detach_retries_recovery_only_when_caller_did_not_receive_success() {
        let (tx, rx) = std::sync::mpsc::channel();
        drop(rx);
        let recovered = std::cell::Cell::new(false);
        report_guard_detach(tx, true, || recovered.set(true));
        assert!(recovered.get());

        let (tx, rx) = std::sync::mpsc::channel();
        report_guard_detach(tx, true, || panic!("caller handles recovery"));
        assert_eq!(rx.recv().unwrap(), true);

        let (tx, rx) = std::sync::mpsc::channel();
        drop(rx);
        report_guard_detach(tx, false, || {
            panic!("failed detach is handled by retry worker")
        });
    }
}
