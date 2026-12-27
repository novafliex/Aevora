//! Ordered widget deliveries. Ready widgets receive every accepted action
//! (task-switcher steps are not interchangeable); a not-yet-ready widget
//! keeps only its latest action, matching the pending-trigger behavior.
use std::{
    collections::{HashMap, VecDeque},
    hash::Hash,
};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum TargetState {
    Ready,
    Waiting,
    Gone,
}

#[derive(Debug, PartialEq, Eq)]
pub(super) enum Action<V> {
    Trigger(V),
    Dismiss,
}

#[derive(Debug, PartialEq, Eq)]
pub(super) struct Delivery<K, V> {
    pub key: K,
    pub pod_id: u64,
    pub action: Action<V>,
    sequence: u64,
}

pub(super) struct ActionQueue<K, V> {
    waiting: HashMap<K, Delivery<K, V>>,
    ready: VecDeque<Delivery<K, V>>,
    active: Option<(K, u64, u64)>,
    sequence: u64,
    max_waiting: usize,
    max_ready: usize,
}

impl<K: Eq + Hash + Clone, V> ActionQueue<K, V> {
    pub(super) fn new(max_waiting: usize, max_ready: usize) -> Self {
        Self {
            waiting: HashMap::new(),
            ready: VecDeque::new(),
            active: None,
            sequence: 0,
            max_waiting,
            max_ready,
        }
    }

    pub(super) fn is_empty(&self) -> bool {
        self.waiting.is_empty() && self.ready.is_empty() && self.active.is_none()
    }

    fn delivery(&mut self, key: K, pod_id: u64, action: Action<V>) -> Delivery<K, V> {
        self.sequence = self.sequence.wrapping_add(1);
        Delivery {
            key,
            pod_id,
            action,
            sequence: self.sequence,
        }
    }

    pub(super) fn trigger(
        &mut self,
        key: K,
        pod_id: u64,
        state: TargetState,
        payload: V,
    ) -> Result<u64, &'static str> {
        match state {
            TargetState::Gone => Err("Widget instance is no longer available"),
            TargetState::Waiting => {
                if !self.waiting.contains_key(&key) && self.waiting.len() >= self.max_waiting {
                    return Err("Too many widgets waiting for activation");
                }
                let event = self.delivery(key.clone(), pod_id, Action::Trigger(payload));
                let sequence = event.sequence;
                self.waiting.insert(key, event);
                Ok(sequence)
            }
            TargetState::Ready => {
                if self.ready.len() >= self.max_ready {
                    return Err("Too many pending widget actions");
                }
                // Keep an older waiting action in its own slot. next() will
                // select it before this ready action even when the FIFO is full.
                if self
                    .waiting
                    .get(&key)
                    .is_some_and(|event| event.pod_id != pod_id)
                {
                    self.waiting.remove(&key);
                }
                let event = self.delivery(key, pod_id, Action::Trigger(payload));
                let sequence = event.sequence;
                self.ready.push_back(event);
                Ok(sequence)
            }
        }
    }

    pub(super) fn dismiss(
        &mut self,
        key: K,
        pod_id: u64,
        state: TargetState,
    ) -> Result<Option<u64>, &'static str> {
        if state == TargetState::Gone {
            self.cancel(&key);
            return Ok(None);
        }
        if state == TargetState::Ready {
            if self.ready.len() >= self.max_ready {
                return Err("Too many pending widget actions");
            }
            // A trigger that was never promoted is canceled by a dismissal.
            self.waiting.remove(&key);
            let event = self.delivery(key, pod_id, Action::Dismiss);
            let sequence = event.sequence;
            self.ready.push_back(event);
            return Ok(Some(sequence));
        }

        // A not-yet-ready widget should not open later because of canceled
        // triggers. If a delivery was already in flight, preserve the final
        // dismissal so an unavoidable main-thread emit cannot win the race.
        let active = self
            .active
            .as_ref()
            .is_some_and(|(id, pod, _)| id == &key && *pod == pod_id);
        if active && !self.waiting.contains_key(&key) && self.waiting.len() >= self.max_waiting {
            return Err("Too many widgets waiting for activation");
        }
        self.cancel(&key);
        if active {
            let event = self.delivery(key.clone(), pod_id, Action::Dismiss);
            let sequence = event.sequence;
            self.waiting.insert(key, event);
            Ok(Some(sequence))
        } else {
            Ok(None)
        }
    }

    fn cancel(&mut self, key: &K) {
        self.waiting.remove(key);
        self.ready.retain(|event| &event.key != key);
        if self.active.as_ref().is_some_and(|(id, _, _)| id == key) {
            self.active = None;
        }
    }

    pub(super) fn remove_sequence(&mut self, sequence: u64) {
        self.waiting.retain(|_, event| event.sequence != sequence);
        self.ready.retain(|event| event.sequence != sequence);
        if self
            .active
            .as_ref()
            .is_some_and(|(_, _, id)| *id == sequence)
        {
            self.active = None;
        }
    }

    /// Choose the oldest deliverable action, including older pending
    /// actions whose pod has just become ready. Keeping the waiting slot
    /// separate prevents a full FIFO from reordering a deferred older step.
    pub(super) fn next(
        &mut self,
        mut target_state: impl FnMut(&K, u64) -> TargetState,
    ) -> Option<Delivery<K, V>> {
        let ready_sequence = self.ready.front().map(|event| event.sequence);
        let mut candidate: Option<(u64, K)> = None;
        self.waiting.retain(|key, event| {
            // Newer waiting actions cannot precede the oldest accepted ready
            // action. Avoid a registry lookup for each of them on every step.
            if ready_sequence.is_some_and(|sequence| event.sequence >= sequence) {
                return true;
            }
            match target_state(key, event.pod_id) {
                TargetState::Gone => false,
                TargetState::Waiting => true,
                TargetState::Ready => {
                    if candidate
                        .as_ref()
                        .is_none_or(|(sequence, _)| event.sequence < *sequence)
                    {
                        candidate = Some((event.sequence, key.clone()));
                    }
                    true
                }
            }
        });
        let event = match candidate {
            Some((_, key)) => self.waiting.remove(&key)?,
            None => self.ready.pop_front()?,
        };
        self.active = Some((event.key.clone(), event.pod_id, event.sequence));
        Some(event)
    }

    pub(super) fn is_active(&self, event: &Delivery<K, V>) -> bool {
        self.active.as_ref().is_some_and(|(key, pod, sequence)| {
            key == &event.key && *pod == event.pod_id && *sequence == event.sequence
        })
    }

    pub(super) fn complete(&mut self, event: &Delivery<K, V>) {
        if self.is_active(event) {
            self.active = None;
        }
    }

    /// If an accepted action's pod began reloading, treat it as a pending
    /// activation again, but never overwrite a more recent waiting action.
    pub(super) fn defer(&mut self, event: Delivery<K, V>) -> Result<(), &'static str> {
        if !self.is_active(&event) {
            return Ok(());
        }
        self.active = None;
        if self
            .waiting
            .get(&event.key)
            .is_some_and(|newer| newer.sequence > event.sequence)
        {
            return Ok(());
        }
        if !self.waiting.contains_key(&event.key) && self.waiting.len() >= self.max_waiting {
            return Err("Too many widgets waiting for activation");
        }
        self.waiting.insert(event.key.clone(), event);
        Ok(())
    }

    pub(super) fn abandon_active(&mut self) {
        self.active = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn new() -> ActionQueue<&'static str, i32> {
        ActionQueue::new(4, 8)
    }
    fn ready(_: &&str, _: u64) -> TargetState {
        TargetState::Ready
    }

    #[test]
    fn queue_is_not_empty_while_a_delivery_is_in_progress() {
        let mut queue = new();
        assert!(queue.is_empty());
        queue.trigger("popup", 1, TargetState::Ready, 1).unwrap();
        let action = queue.next(ready).unwrap();
        assert!(!queue.is_empty());
        queue.complete(&action);
        assert!(queue.is_empty());
    }

    #[test]
    fn ready_widget_receives_every_task_switcher_step_in_order() {
        let mut queue = new();
        for step in [1, 2, 3] {
            queue
                .trigger("switcher", 1, TargetState::Ready, step)
                .unwrap();
        }
        for step in [1, 2, 3] {
            let action = queue.next(ready).unwrap();
            assert_eq!(action.action, Action::Trigger(step));
            queue.complete(&action);
        }
        assert!(queue.next(ready).is_none());
    }

    #[test]
    fn latest_waiting_action_is_promoted_before_a_new_ready_trigger() {
        let mut queue = new();
        queue.trigger("popup", 1, TargetState::Waiting, 1).unwrap();
        queue.trigger("popup", 1, TargetState::Waiting, 2).unwrap();
        assert!(queue.next(|_, _| TargetState::Waiting).is_none());
        queue.trigger("popup", 1, TargetState::Ready, 3).unwrap();
        for step in [2, 3] {
            let action = queue.next(ready).unwrap();
            assert_eq!(action.action, Action::Trigger(step));
            queue.complete(&action);
        }
        assert!(queue.next(ready).is_none());
    }

    #[test]
    fn ready_dismiss_is_ordered_after_accepted_triggers() {
        let mut queue = new();
        queue.trigger("popup", 1, TargetState::Ready, 1).unwrap();
        queue.dismiss("popup", 1, TargetState::Ready).unwrap();
        let first = queue.next(ready).unwrap();
        assert_eq!(first.action, Action::Trigger(1));
        queue.complete(&first);
        let second = queue.next(ready).unwrap();
        assert_eq!(second.action, Action::Dismiss);
        queue.complete(&second);
    }

    #[test]
    fn unready_dismiss_cancels_waiting_and_queued_older_delivery() {
        let mut queue = new();
        queue.trigger("popup", 1, TargetState::Ready, 1).unwrap();
        queue.trigger("popup", 1, TargetState::Waiting, 2).unwrap();
        assert_eq!(
            queue.dismiss("popup", 1, TargetState::Waiting).unwrap(),
            None
        );
        assert!(queue.next(ready).is_none());
    }

    #[test]
    fn dismissal_during_dispatch_supersedes_old_action_and_preserves_final_state() {
        let mut queue = new();
        queue.trigger("popup", 1, TargetState::Ready, 1).unwrap();
        let old = queue.next(ready).unwrap();
        assert!(queue.is_active(&old));
        queue.dismiss("popup", 1, TargetState::Waiting).unwrap();
        assert!(!queue.is_active(&old));
        queue.defer(old).unwrap();
        let next = queue.next(ready).unwrap();
        assert_eq!(next.action, Action::Dismiss);
        queue.complete(&next);
    }

    #[test]
    fn stale_pod_is_dropped_and_replacement_keeps_its_own_action() {
        let mut queue = new();
        queue.trigger("popup", 1, TargetState::Waiting, 1).unwrap();
        assert!(queue.next(|_, _| TargetState::Gone).is_none());
        queue.trigger("popup", 2, TargetState::Waiting, 2).unwrap();
        let action = queue
            .next(|_, id| {
                if id == 2 {
                    TargetState::Ready
                } else {
                    TargetState::Gone
                }
            })
            .unwrap();
        assert_eq!(action.pod_id, 2);
        assert_eq!(action.action, Action::Trigger(2));
        queue.complete(&action);
    }

    #[test]
    fn reload_defers_without_overwriting_a_newer_waiting_action() {
        let mut queue = new();
        queue.trigger("popup", 1, TargetState::Ready, 1).unwrap();
        let old = queue.next(ready).unwrap();
        queue.trigger("popup", 1, TargetState::Waiting, 2).unwrap();
        queue.defer(old).unwrap();
        let action = queue.next(ready).unwrap();
        assert_eq!(action.action, Action::Trigger(2));
        queue.complete(&action);
    }

    #[test]
    fn deferred_older_ready_step_precedes_later_step_after_reload() {
        let mut queue = ActionQueue::new(1, 2);
        queue.trigger("switcher", 1, TargetState::Ready, 1).unwrap();
        queue.trigger("switcher", 1, TargetState::Ready, 2).unwrap();
        let first = queue.next(ready).unwrap();
        queue.defer(first).unwrap();
        for step in [1, 2] {
            let action = queue.next(ready).unwrap();
            assert_eq!(action.action, Action::Trigger(step));
            queue.complete(&action);
        }
    }

    #[test]
    fn queue_limits_reject_new_actions_without_displacing_accepted_steps() {
        let mut queue = ActionQueue::new(1, 2);
        queue.trigger("a", 1, TargetState::Waiting, 1).unwrap();
        assert!(queue.trigger("b", 2, TargetState::Waiting, 2).is_err());
        queue.trigger("a", 1, TargetState::Ready, 3).unwrap();
        queue.trigger("a", 1, TargetState::Ready, 4).unwrap();
        assert!(queue.trigger("a", 1, TargetState::Ready, 5).is_err());
        for step in [1, 3, 4] {
            let action = queue.next(ready).unwrap();
            assert_eq!(action.action, Action::Trigger(step));
            queue.complete(&action);
        }
    }
    #[test]
    fn unsuccessful_worker_spawn_can_remove_only_its_own_action() {
        let mut queue = new();
        queue.trigger("switcher", 1, TargetState::Ready, 1).unwrap();
        let failed = queue.trigger("switcher", 1, TargetState::Ready, 2).unwrap();
        queue.trigger("switcher", 1, TargetState::Ready, 3).unwrap();
        queue.remove_sequence(failed);
        for step in [1, 3] {
            let action = queue.next(ready).unwrap();
            assert_eq!(action.action, Action::Trigger(step));
            queue.complete(&action);
        }
        assert!(queue.next(ready).is_none());
    }

    #[test]
    fn dispatcher_panic_releases_active_slot_without_discarding_queued_actions() {
        let mut queue = new();
        queue.trigger("switcher", 1, TargetState::Ready, 1).unwrap();
        queue.trigger("switcher", 1, TargetState::Ready, 2).unwrap();
        let interrupted = queue.next(ready).unwrap();
        queue.abandon_active();
        assert!(!queue.is_active(&interrupted));
        let next = queue.next(ready).unwrap();
        assert_eq!(next.action, Action::Trigger(2));
        queue.complete(&next);
    }
}
