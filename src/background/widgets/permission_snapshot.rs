// The caller holds the permission state lock across this operation. Publish
// the new decisions only after the persisted snapshot succeeds.
pub(super) fn commit_snapshot<T, E>(
    current: &mut T,
    candidate: T,
    persist: impl FnOnce(&T) -> Result<(), E>,
) -> Result<(), E> {
    persist(&candidate)?;
    *current = candidate;
    Ok(())
}

/// Do not block the invoking thread when the permission queue is full.
pub(super) fn enqueue_permission_request<T>(
    sender: &std::sync::mpsc::SyncSender<T>,
    request: T,
) -> Result<(), &'static str> {
    use std::sync::mpsc::TrySendError;
    sender.try_send(request).map_err(|error| match error {
        TrySendError::Full(_) => "Too many pending permission requests.",
        TrySendError::Disconnected(_) => "Permission dialog queue is not available.",
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn full_and_disconnected_dialog_queues_fail_without_blocking_or_displacing_requests() {
        let (sender, receiver) = std::sync::mpsc::sync_channel(1);
        assert_eq!(enqueue_permission_request(&sender, 1), Ok(()));
        assert_eq!(
            enqueue_permission_request(&sender, 2),
            Err("Too many pending permission requests.")
        );
        assert_eq!(receiver.recv().unwrap(), 1);
        drop(receiver);
        assert_eq!(
            enqueue_permission_request(&sender, 3),
            Err("Permission dialog queue is not available.")
        );
    }

    #[test]
    fn failed_persistence_does_not_publish_new_permissions() {
        let mut current = vec!["deny"];
        let result = commit_snapshot(&mut current, vec!["allow"], |_| Err("disk failure"));
        assert_eq!(result, Err("disk failure"));
        assert_eq!(current, ["deny"]);
    }

    #[test]
    fn successful_persistence_matches_the_published_snapshot() {
        let mut current = vec!["allow"];
        let mut stored = Vec::new();
        commit_snapshot(&mut current, vec!["deny"], |candidate| {
            stored = candidate.clone();
            Ok::<_, ()>(())
        })
        .unwrap();
        assert_eq!(stored, current);
        assert_eq!(current, ["deny"]);
    }
}
