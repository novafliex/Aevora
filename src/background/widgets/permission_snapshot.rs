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

#[cfg(test)]
mod tests {
    use super::*;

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
