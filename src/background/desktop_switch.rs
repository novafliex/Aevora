//! Serialized desktop transition state; the public active flag is also the
//! taskbar/widget event gate and must roll back on failed activation.
use std::sync::atomic::{AtomicBool, Ordering};

#[derive(Default)]
pub(super) struct DesktopSwitchState {
    restore_pending: bool,
}

#[derive(Debug, PartialEq, Eq)]
pub(super) enum SwitchError<E> {
    Activate { cause: E, rollback: Option<E> },
    Restore(E),
}

impl DesktopSwitchState {
    pub(super) const fn new() -> Self {
        Self {
            restore_pending: false,
        }
    }

    pub(super) fn transition<E>(
        &mut self,
        active: &AtomicBool,
        target: bool,
        activate: impl FnOnce() -> Result<(), E>,
        mut restore: impl FnMut() -> Result<(), E>,
    ) -> Result<bool, SwitchError<E>> {
        let current = active.load(Ordering::Acquire);
        if target == current && (target || !self.restore_pending) {
            return Ok(false);
        }
        if target {
            // A previous failed recovery must not be abandoned in favor of
            // another hide. Retry Windows restoration before activating.
            if self.restore_pending {
                restore().map_err(SwitchError::Restore)?;
                self.restore_pending = false;
            }
            active.store(true, Ordering::Release);
            if let Err(cause) = activate() {
                active.store(false, Ordering::Release);
                let rollback = restore().err();
                self.restore_pending = rollback.is_some();
                return Err(SwitchError::Activate { cause, rollback });
            }
        } else {
            // Stop accepting new hide requests before asking the service to restore.
            active.store(false, Ordering::Release);
            let result = restore();
            self.restore_pending = result.is_err();
            result.map_err(SwitchError::Restore)?;
        }
        Ok(true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn failed_activation_returns_to_windows_even_when_rollback_fails() {
        let flag = AtomicBool::new(false);
        let mut state = DesktopSwitchState::default();
        let result = state.transition(
            &flag,
            true,
            || {
                assert!(flag.load(Ordering::Acquire));
                Err("activation")
            },
            || {
                assert!(!flag.load(Ordering::Acquire));
                Err("restore")
            },
        );
        assert_eq!(
            result,
            Err(SwitchError::Activate {
                cause: "activation",
                rollback: Some("restore")
            })
        );
        assert!(!flag.load(Ordering::Acquire));
        assert!(state.restore_pending);
    }

    #[test]
    fn selecting_windows_again_retries_failed_restore_then_becomes_noop() {
        let flag = AtomicBool::new(true);
        let mut state = DesktopSwitchState::default();
        assert_eq!(
            state.transition(&flag, false, || Ok(()), || Err("restore")),
            Err(SwitchError::Restore("restore"))
        );
        assert!(!flag.load(Ordering::Acquire));
        assert_eq!(
            state.transition(&flag, false, || Ok(()), || Ok::<_, &str>(())),
            Ok(true)
        );
        assert_eq!(
            state.transition(
                &flag,
                false,
                || Ok::<_, &str>(()),
                || panic!("already restored")
            ),
            Ok(false)
        );
    }

    #[test]
    fn new_activation_cannot_bypass_failed_native_restoration() {
        let flag = AtomicBool::new(true);
        let mut state = DesktopSwitchState::default();
        assert!(
            state
                .transition(&flag, false, || Ok(()), || Err("restore"))
                .is_err()
        );
        assert_eq!(
            state.transition(
                &flag,
                true,
                || panic!("unsafe activation"),
                || Err("still failed")
            ),
            Err(SwitchError::Restore("still failed"))
        );
        assert!(!flag.load(Ordering::Acquire));
        assert_eq!(
            state.transition(
                &flag,
                true,
                || {
                    assert!(flag.load(Ordering::Acquire));
                    Ok::<_, &str>(())
                },
                || {
                    assert!(!flag.load(Ordering::Acquire));
                    Ok(())
                }
            ),
            Ok(true)
        );
    }
}
