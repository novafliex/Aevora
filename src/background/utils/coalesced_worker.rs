//! A transient single worker for repeated "refresh latest state" requests.
//! Requests during a pass set one pending bit; the worker drains that bit
//! before becoming idle, atomically with accepting new requests.
use std::{io, panic::catch_unwind, sync::Mutex, thread};

#[derive(Default)]
struct WorkerState {
    running: bool,
    pending: bool,
}

pub(crate) struct CoalescedWorker {
    name: &'static str,
    run: fn(),
    on_panic: fn(),
    state: Mutex<WorkerState>,
}

impl CoalescedWorker {
    pub(crate) const fn new(name: &'static str, run: fn(), on_panic: fn()) -> Self {
        Self {
            name,
            run,
            on_panic,
            state: Mutex::new(WorkerState {
                running: false,
                pending: false,
            }),
        }
    }

    /// Start a worker when idle, or request exactly one more pass while busy.
    /// Holding the gate through spawn also prevents a failed spawn from
    /// silently losing another caller's accepted request.
    pub(crate) fn request(&'static self) -> io::Result<()> {
        let mut state = self.state.lock().unwrap_or_else(|error| error.into_inner());
        if state.running {
            state.pending = true;
            return Ok(());
        }
        state.running = true;
        let result = thread::Builder::new()
            .name(self.name.to_owned())
            .spawn(move || self.drain());
        if let Err(error) = result {
            state.running = false;
            state.pending = false;
            return Err(error);
        }
        Ok(())
    }

    fn drain(&self) {
        loop {
            // A panic in a pass must not permanently wedge future requests.
            if catch_unwind(self.run).is_err() {
                let _ = catch_unwind(self.on_panic);
            }
            let mut state = self.state.lock().unwrap_or_else(|error| error.into_inner());
            if state.pending {
                state.pending = false;
            } else {
                state.running = false;
                return;
            }
        }
    }

    #[cfg(test)]
    fn is_running(&self) -> bool {
        self.state
            .lock()
            .unwrap_or_else(|error| error.into_inner())
            .running
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        sync::{
            Barrier, LazyLock,
            atomic::{AtomicUsize, Ordering},
        },
        time::{Duration, Instant},
    };

    fn wait_idle(worker: &CoalescedWorker) {
        let deadline = Instant::now() + Duration::from_secs(5);
        while worker.is_running() {
            assert!(Instant::now() < deadline, "worker did not become idle");
            thread::sleep(Duration::from_millis(1));
        }
    }
    fn unexpected_panic() {
        panic!("unexpected worker panic");
    }

    #[test]
    fn burst_during_slow_pass_runs_only_one_more_pass() {
        static ENTER: LazyLock<Barrier> = LazyLock::new(|| Barrier::new(2));
        static LEAVE: LazyLock<Barrier> = LazyLock::new(|| Barrier::new(2));
        static PASSES: AtomicUsize = AtomicUsize::new(0);
        static WORKER: CoalescedWorker = CoalescedWorker::new("test-burst", run, unexpected_panic);
        fn run() {
            if PASSES.fetch_add(1, Ordering::SeqCst) == 0 {
                ENTER.wait();
                LEAVE.wait();
            }
        }
        WORKER.request().unwrap();
        ENTER.wait();
        thread::scope(|scope| {
            for _ in 0..8 {
                scope.spawn(|| {
                    for _ in 0..100 {
                        WORKER.request().unwrap();
                    }
                });
            }
        });
        assert_eq!(PASSES.load(Ordering::SeqCst), 1);
        LEAVE.wait();
        wait_idle(&WORKER);
        assert_eq!(PASSES.load(Ordering::SeqCst), 2);
        WORKER.request().unwrap();
        wait_idle(&WORKER);
        assert_eq!(PASSES.load(Ordering::SeqCst), 3);
    }

    #[test]
    fn request_from_inside_callback_is_not_lost_or_deadlocked() {
        static PASSES: AtomicUsize = AtomicUsize::new(0);
        static WORKER: CoalescedWorker =
            CoalescedWorker::new("test-reentrant", run, unexpected_panic);
        fn run() {
            if PASSES.fetch_add(1, Ordering::SeqCst) == 0 {
                WORKER.request().unwrap();
            }
        }
        WORKER.request().unwrap();
        wait_idle(&WORKER);
        assert_eq!(PASSES.load(Ordering::SeqCst), 2);
    }

    #[test]
    fn panicking_callback_does_not_wedge_worker_or_drop_pending_pass() {
        static PASSES: AtomicUsize = AtomicUsize::new(0);
        static PANICS: AtomicUsize = AtomicUsize::new(0);
        static WORKER: CoalescedWorker = CoalescedWorker::new("test-panic", run, on_panic);
        fn run() {
            if PASSES.fetch_add(1, Ordering::SeqCst) == 0 {
                WORKER.request().unwrap();
                panic!("injected failure");
            }
        }
        fn on_panic() {
            PANICS.fetch_add(1, Ordering::SeqCst);
        }
        WORKER.request().unwrap();
        wait_idle(&WORKER);
        assert_eq!(PASSES.load(Ordering::SeqCst), 2);
        assert_eq!(PANICS.load(Ordering::SeqCst), 1);
        WORKER.request().unwrap();
        wait_idle(&WORKER);
        assert_eq!(PASSES.load(Ordering::SeqCst), 3);
    }
}
