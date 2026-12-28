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

/// Verify the caller's baseline while holding the same state lock used to
/// persist changes. A stale settings snapshot must not overwrite a newer
/// permission decision.
pub(super) fn commit_snapshot_if_unchanged<T: PartialEq, E>(
    current: &mut T,
    expected: Option<&T>,
    candidate: T,
    conflict: impl FnOnce() -> E,
    persist: impl FnOnce(&T) -> Result<(), E>,
) -> Result<(), E> {
    if expected.is_some_and(|snapshot| snapshot != current) {
        return Err(conflict());
    }
    commit_snapshot(current, candidate, persist)
}

/// If settings already decided a permission while its dialog was open,
/// leave that persisted decision alone. A denial from either source also
/// prevents the pending invocation from being granted.
pub(super) fn existing_dialog_decision(existing: Option<bool>, answer: bool) -> Option<bool> {
    existing.map(|allowed| allowed && answer)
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
    fn pending_prompt_cannot_overwrite_or_bypass_a_settings_denial() {
        assert_eq!(existing_dialog_decision(Some(false), true), Some(false));
        assert_eq!(existing_dialog_decision(Some(true), false), Some(false));
        assert_eq!(existing_dialog_decision(Some(true), true), Some(true));
        assert_eq!(existing_dialog_decision(None, true), None);
        assert_eq!(existing_dialog_decision(None, false), None);
    }

    #[test]
    fn stale_settings_snapshot_does_not_persist_or_replace_new_decisions() {
        let mut current = vec!["deny", "deny"];
        let expected = vec!["deny", "allow"];
        let result = commit_snapshot_if_unchanged(
            &mut current,
            Some(&expected),
            vec!["allow", "allow"],
            || "conflict",
            |_| panic!("unexpected stale persistence"),
        );
        assert_eq!(result, Err("conflict"));
        assert_eq!(current, ["deny", "deny"]);
    }

    #[test]
    fn matching_snapshot_commits_and_legacy_write_remains_supported() {
        let mut current = vec!["deny"];
        let expected = current.clone();
        commit_snapshot_if_unchanged(
            &mut current,
            Some(&expected),
            vec!["allow"],
            || "conflict",
            |_| Ok(()),
        )
        .unwrap();
        assert_eq!(current, ["allow"]);
        commit_snapshot_if_unchanged(&mut current, None, vec!["deny"], || "conflict", |_| Ok(()))
            .unwrap();
        assert_eq!(current, ["deny"]);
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
