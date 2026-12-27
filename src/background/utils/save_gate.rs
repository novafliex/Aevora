use std::sync::{
    Mutex,
    atomic::{AtomicBool, Ordering},
};

/// Serialize a debounced writer and the final orderly-exit flush. The flush
/// takes its snapshot only after an earlier write finishes, so an older
/// debounced snapshot cannot overwrite the final state.
pub(crate) struct SaveGate {
    requested: AtomicBool,
    writer: Mutex<()>,
}

impl SaveGate {
    pub(crate) const fn new() -> Self {
        Self {
            requested: AtomicBool::new(false),
            writer: Mutex::new(()),
        }
    }

    pub(crate) fn request(&self) {
        self.requested.store(true, Ordering::Release);
    }

    pub(crate) fn write<T>(&self, task: impl FnOnce() -> T) -> T {
        let _guard = self
            .writer
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        task()
    }

    pub(crate) fn flush_if_requested<E>(
        &self,
        task: impl FnOnce() -> Result<(), E>,
    ) -> Result<(), E> {
        if self.requested.load(Ordering::Acquire) {
            self.write(task)?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, mpsc};

    #[test]
    fn exit_does_not_start_unused_storage() {
        let gate = SaveGate::new();
        gate.flush_if_requested(|| -> Result<(), ()> { panic!("unused storage") })
            .unwrap();
    }

    #[test]
    fn final_flush_is_serialized_after_an_in_flight_older_write() {
        let gate = Arc::new(SaveGate::new());
        gate.request();
        let result = Arc::new(Mutex::new(Vec::new()));
        let (started_tx, started_rx) = mpsc::channel();
        let (done_tx, done_rx) = mpsc::channel();
        let older = gate.clone();
        let older_result = result.clone();
        let old_thread = std::thread::spawn(move || {
            older.write(|| {
                started_tx.send(()).unwrap();
                done_rx.recv().unwrap();
                older_result.lock().unwrap().push("old");
            })
        });
        started_rx.recv().unwrap();
        let final_gate = gate.clone();
        let final_result = result.clone();
        let final_thread = std::thread::spawn(move || {
            final_gate
                .flush_if_requested(|| {
                    final_result.lock().unwrap().push("latest");
                    Ok::<(), ()>(())
                })
                .unwrap()
        });
        done_tx.send(()).unwrap();
        old_thread.join().unwrap();
        final_thread.join().unwrap();
        assert_eq!(*result.lock().unwrap(), ["old", "latest"]);
    }
}
