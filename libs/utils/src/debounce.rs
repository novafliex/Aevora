use std::sync::{Arc, Condvar, Mutex};
use std::time::{Duration, Instant};

struct Pending<T> {
    latest: Option<T>,
    deadline: Option<Instant>,
    flush: bool,
    closed: bool,
}

/// A trailing-edge debouncer with a single replaceable pending value. A slow
/// callback or high-frequency watcher cannot accumulate an unbounded channel
/// of stale work. The callback runs outside the state lock.
pub fn debounce<F, T>(closure: F, delay: Duration) -> Debounce<T>
where
    F: Fn(T) + Send + Sync + 'static,
    T: Send + Sync + 'static,
{
    let state = Arc::new((
        Mutex::new(Pending {
            latest: None,
            deadline: None,
            flush: false,
            closed: false,
        }),
        Condvar::new(),
    ));
    let worker_state = state.clone();
    let thread = std::thread::spawn(move || {
        let (lock, wake) = &*worker_state;
        loop {
            let next = {
                let mut pending = lock.lock().unwrap_or_else(|p| p.into_inner());
                loop {
                    if pending.latest.is_some() {
                        let remaining = pending
                            .deadline
                            .map(|deadline| deadline.saturating_duration_since(Instant::now()))
                            .unwrap_or_default();
                        if pending.flush || pending.closed || remaining.is_zero() {
                            pending.flush = false;
                            pending.deadline = None;
                            break pending.latest.take();
                        }
                        pending = wake
                            .wait_timeout(pending, remaining)
                            .unwrap_or_else(|p| p.into_inner())
                            .0;
                    } else if pending.closed {
                        return;
                    } else {
                        pending = wake.wait(pending).unwrap_or_else(|p| p.into_inner());
                    }
                }
            };
            if let Some(value) = next {
                // A failed callback cannot make future watcher callbacks panic
                // or silently kill the scheduling thread.
                if std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| closure(value)))
                    .is_err()
                {
                    eprintln!("Debounced callback panicked");
                }
            }
        }
    });
    Debounce {
        state,
        delay,
        _thread: thread,
    }
}

pub struct Debounce<T> {
    state: Arc<(Mutex<Pending<T>>, Condvar)>,
    delay: Duration,
    _thread: std::thread::JoinHandle<()>,
}

impl<T> Debounce<T> {
    pub fn call(&self, param: T) {
        let (lock, wake) = &*self.state;
        let mut pending = lock.lock().unwrap_or_else(|p| p.into_inner());
        if pending.closed {
            return;
        }
        pending.latest = Some(param);
        pending.deadline = Instant::now().checked_add(self.delay);
        wake.notify_one();
    }

    /// Flush pending work promptly, but keep the debouncer usable.
    pub fn terminate(&self) {
        let (lock, wake) = &*self.state;
        let mut pending = lock.lock().unwrap_or_else(|p| p.into_inner());
        if pending.latest.is_some() {
            pending.flush = true;
            wake.notify_one();
        }
    }
}

impl<T> Drop for Debounce<T> {
    fn drop(&mut self) {
        let (lock, wake) = &*self.state;
        let mut pending = lock.lock().unwrap_or_else(|p| p.into_inner());
        pending.closed = true;
        wake.notify_one();
        // Do not join here: an owner may be dropping this from its callback
        // or holding a lock the final flush needs. The worker exits after it
        // processes the last pending value.
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc;

    #[test]
    fn it_works() {
        let effect_run_times = Arc::new(Mutex::new(0));
        let param = Arc::new(Mutex::new(0));
        let dup_effect_run_times = effect_run_times.clone();
        let dup_param = param.clone();
        let debounce_fn = debounce(
            move |param| {
                *dup_effect_run_times.lock().unwrap() += 1;
                *dup_param.lock().unwrap() = param;
            },
            std::time::Duration::from_millis(100),
        );
        {
            // Multiple rapid calls - only the last one should execute after delay
            debounce_fn.call(1);
            debounce_fn.call(2);
            debounce_fn.call(3);
            std::thread::sleep(std::time::Duration::from_millis(150));
            assert_eq!(*effect_run_times.lock().unwrap(), 1); // Execute only once
            assert_eq!(*param.lock().unwrap(), 3); // With the last parameter
        }

        {
            // Single call after waiting
            debounce_fn.call(4);
            std::thread::sleep(std::time::Duration::from_millis(150));
            assert_eq!(*effect_run_times.lock().unwrap(), 2);
            assert_eq!(*param.lock().unwrap(), 4);
        }

        {
            // Multiple calls, then terminate before execution
            debounce_fn.call(5);
            debounce_fn.call(6);
            std::thread::sleep(std::time::Duration::from_millis(50)); // Wait less than delay
            debounce_fn.terminate(); // Terminate during debounce period
            std::thread::sleep(std::time::Duration::from_millis(100));
            assert_eq!(*effect_run_times.lock().unwrap(), 3); // Should execute on terminate
            assert_eq!(*param.lock().unwrap(), 6); // With the last parameter
        }
    }

    #[test]
    fn debounce_resets_on_new_calls() {
        let effect_run_times = Arc::new(Mutex::new(0));
        let param = Arc::new(Mutex::new(0));
        let dup_effect_run_times = effect_run_times.clone();
        let dup_param = param.clone();
        let debounce_fn = debounce(
            move |param| {
                *dup_effect_run_times.lock().unwrap() += 1;
                *dup_param.lock().unwrap() = param;
            },
            std::time::Duration::from_millis(100),
        );

        // Call every 50ms for 250ms total - debounce should keep resetting
        debounce_fn.call(1);
        std::thread::sleep(std::time::Duration::from_millis(50));
        debounce_fn.call(2);
        std::thread::sleep(std::time::Duration::from_millis(50));
        debounce_fn.call(3);
        std::thread::sleep(std::time::Duration::from_millis(50));
        debounce_fn.call(4);

        // No execution yet because debounce keeps resetting
        assert_eq!(*effect_run_times.lock().unwrap(), 0);

        // Wait for debounce to complete
        std::thread::sleep(std::time::Duration::from_millis(150));
        assert_eq!(*effect_run_times.lock().unwrap(), 1);
        assert_eq!(*param.lock().unwrap(), 4); // Last parameter
    }
    #[test]
    fn slow_callback_coalesces_thousands_of_calls_into_one_pending_value() {
        let (started_tx, started_rx) = mpsc::channel();
        let (allow_tx, allow_rx) = mpsc::channel();
        let allow_rx = Mutex::new(allow_rx);
        let (result_tx, result_rx) = mpsc::channel();
        let debouncer = debounce(
            move |value| {
                if value == 0 {
                    started_tx.send(()).unwrap();
                    allow_rx.lock().unwrap().recv().unwrap();
                }
                result_tx.send(value).unwrap();
            },
            Duration::from_secs(1),
        );
        debouncer.call(0);
        debouncer.terminate();
        started_rx.recv_timeout(Duration::from_secs(2)).unwrap();
        for value in 1..=10_000 {
            debouncer.call(value);
        }
        debouncer.terminate();
        allow_tx.send(()).unwrap();
        assert_eq!(result_rx.recv_timeout(Duration::from_secs(2)).unwrap(), 0);
        assert_eq!(
            result_rx.recv_timeout(Duration::from_secs(2)).unwrap(),
            10_000
        );
        assert!(result_rx.recv_timeout(Duration::from_millis(100)).is_err());
    }

    #[test]
    fn drop_flushes_latest_value_and_then_releases_worker() {
        let (tx, rx) = mpsc::channel();
        let debouncer = debounce(
            move |value| {
                tx.send(value).unwrap();
            },
            Duration::from_secs(5),
        );
        debouncer.call(1);
        debouncer.call(2);
        drop(debouncer);
        assert_eq!(rx.recv_timeout(Duration::from_secs(2)).unwrap(), 2);
        assert!(rx.recv_timeout(Duration::from_secs(2)).is_err());
    }
    #[test]
    fn a_panicking_callback_does_not_disable_subsequent_work() {
        let (tx, rx) = mpsc::channel();
        let debouncer = debounce(
            move |value| {
                tx.send(value).unwrap();
                if value == 1 {
                    panic!("synthetic callback failure");
                }
            },
            Duration::from_secs(1),
        );
        debouncer.call(1);
        debouncer.terminate();
        assert_eq!(rx.recv_timeout(Duration::from_secs(2)).unwrap(), 1);
        debouncer.call(2);
        debouncer.terminate();
        assert_eq!(rx.recv_timeout(Duration::from_secs(2)).unwrap(), 2);
    }
}
