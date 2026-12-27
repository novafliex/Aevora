//! Rotate a collection against its current length, even after settings edits.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum ChangeDirection {
    Next,
    Previous,
}

// A stalled consumer cannot accumulate an unbounded backlog of stale clicks.
pub(super) fn manual_queue() -> (
    tokio::sync::mpsc::Sender<ChangeDirection>,
    tokio::sync::mpsc::Receiver<ChangeDirection>,
) {
    tokio::sync::mpsc::channel(64)
}
pub(super) fn sequential_index(
    current: usize,
    len: usize,
    direction: ChangeDirection,
) -> Option<usize> {
    if len == 0 {
        return None;
    }
    let current = current % len;
    Some(match direction {
        ChangeDirection::Next => (current + 1) % len,
        ChangeDirection::Previous => {
            if current == 0 {
                len - 1
            } else {
                current - 1
            }
        }
    })
}

/// Map one uniformly sampled index from 0..len-1 onto all positions except
/// the currently displayed one, without a retry loop.
pub(super) fn distinct_index(current: usize, len: usize, sample: usize) -> Option<usize> {
    if len < 2 || sample >= len - 1 {
        return None;
    }
    let current = current % len;
    Some(if sample >= current {
        sample + 1
    } else {
        sample
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn manual_queue_is_bounded_and_preserves_the_order_of_accepted_clicks() {
        let (tx, mut rx) = manual_queue();
        for i in 0..64 {
            let direction = if i % 2 == 0 {
                ChangeDirection::Next
            } else {
                ChangeDirection::Previous
            };
            tx.try_send(direction).unwrap();
        }
        assert!(matches!(
            tx.try_send(ChangeDirection::Next),
            Err(tokio::sync::mpsc::error::TrySendError::Full(_))
        ));
        for i in 0..64 {
            let direction = if i % 2 == 0 {
                ChangeDirection::Next
            } else {
                ChangeDirection::Previous
            };
            assert_eq!(rx.try_recv().unwrap(), direction);
        }
        tx.try_send(ChangeDirection::Previous).unwrap();
        assert_eq!(rx.try_recv().unwrap(), ChangeDirection::Previous);
    }

    #[test]
    fn previous_after_shrink_starts_from_the_displayed_index() {
        assert_eq!(sequential_index(6, 3, ChangeDirection::Previous), Some(2));
        assert_eq!(
            sequential_index(usize::MAX, 3, ChangeDirection::Next),
            Some((usize::MAX % 3 + 1) % 3)
        );
    }

    #[test]
    fn empty_and_single_collections_are_safe() {
        assert_eq!(sequential_index(4, 0, ChangeDirection::Next), None);
        assert_eq!(sequential_index(4, 1, ChangeDirection::Previous), Some(0));
        assert_eq!(distinct_index(4, 1, 0), None);
    }

    #[test]
    fn random_mapping_covers_every_other_displayed_position_exactly_once() {
        for len in 2..30 {
            for current in 0..len * 3 {
                let actual: Vec<_> = (0..len - 1)
                    .map(|sample| distinct_index(current, len, sample).unwrap())
                    .collect();
                let expected: Vec<_> = (0..len).filter(|index| *index != current % len).collect();
                assert_eq!(actual, expected);
            }
        }
    }
}
