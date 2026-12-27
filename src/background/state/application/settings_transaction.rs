//! Keep settings mutation, persistence, publication and effects in order.
//! The read is deliberately inside the gate, so concurrent partial edits are
//! based on the most recently committed snapshot.
use std::sync::Mutex;

pub(super) fn update_snapshot<T, E>(
    gate: &Mutex<()>,
    read: impl FnOnce() -> T,
    mutate: impl FnOnce(&mut T) -> Result<bool, E>,
    persist: impl FnOnce(&T) -> Result<(), E>,
    publish: impl FnOnce(T) -> Result<(), E>,
) -> Result<(), E> {
    let _guard = gate.lock().unwrap_or_else(|error| error.into_inner());
    let mut candidate = read();
    if !mutate(&mut candidate)? {
        return Ok(());
    }
    persist(&candidate)?;
    publish(candidate)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Arc, Barrier};

    #[test]
    fn failed_save_never_publishes_candidate() {
        let gate = Mutex::new(());
        let result = update_snapshot(
            &gate,
            || vec!["old"],
            |candidate| {
                candidate.push("new");
                Ok(true)
            },
            |_| Err("disk error"),
            |_| panic!("failed write must not publish"),
        );
        assert_eq!(result, Err("disk error"));
    }

    #[test]
    fn no_change_never_persists_or_publishes() {
        let gate = Mutex::new(());
        let result = update_snapshot(
            &gate,
            || vec!["old"],
            |_| Ok::<bool, ()>(false),
            |_| panic!("unchanged settings must not persist"),
            |_| panic!("unchanged settings must not publish"),
        );
        assert_eq!(result, Ok(()));
    }

    #[test]
    fn concurrent_partial_updates_merge_and_persist_before_publication() {
        let gate = Arc::new(Mutex::new(()));
        let current = Arc::new(Mutex::new(vec![]));
        let persisted = Arc::new(Mutex::new(vec![]));
        let barrier = Arc::new(Barrier::new(3));
        std::thread::scope(|scope| {
            for value in [1, 2] {
                let gate = gate.clone();
                let current = current.clone();
                let persisted = persisted.clone();
                let barrier = barrier.clone();
                scope.spawn(move || {
                    barrier.wait();
                    update_snapshot(
                        &gate,
                        || current.lock().unwrap().clone(),
                        |candidate| {
                            candidate.push(value);
                            Ok::<_, ()>(true)
                        },
                        |candidate| {
                            *persisted.lock().unwrap() = candidate.clone();
                            Ok(())
                        },
                        |candidate| {
                            assert_eq!(*persisted.lock().unwrap(), candidate);
                            *current.lock().unwrap() = candidate;
                            Ok(())
                        },
                    )
                    .unwrap();
                });
            }
            barrier.wait();
        });
        let current = current.lock().unwrap();
        assert_eq!(*current, *persisted.lock().unwrap());
        assert_eq!(current.len(), 2);
        assert!(current.contains(&1) && current.contains(&2));
    }
}
