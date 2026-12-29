//! Bounded liveness recovery and per-probe acknowledgement tracking.
use std::time::{Duration, Instant};

#[derive(Debug, PartialEq, Eq)]
pub(super) enum TimeoutDecision {
    WaitForMount,
    Reload(u8),
    GiveUp,
}

pub(super) struct RetryBudget {
    max_reloads: u8,
    failures: u8,
}

impl RetryBudget {
    pub(super) fn new(max_reloads: u8) -> Self {
        Self {
            max_reloads,
            failures: 0,
        }
    }

    pub(super) fn reset(&mut self) {
        self.failures = 0;
    }

    pub(super) fn timeout(&mut self, in_mount_grace: bool) -> TimeoutDecision {
        if in_mount_grace {
            return TimeoutDecision::WaitForMount;
        }
        if self.failures >= self.max_reloads {
            return TimeoutDecision::GiveUp;
        }
        self.failures += 1;
        TimeoutDecision::Reload(self.failures)
    }
}

/// Counts consecutive missed probes so a single system-wide stall does not
/// trigger a reload of every visible widget.
pub(super) struct MissStreak {
    misses: u8,
    required: u8,
}

impl MissStreak {
    pub(super) fn new(required: u8) -> Self {
        Self {
            misses: 0,
            required: required.max(1),
        }
    }

    pub(super) fn reset(&mut self) {
        self.misses = 0;
    }

    pub(super) fn record(&mut self) -> bool {
        self.misses = self.misses.saturating_add(1);
        self.misses >= self.required
    }

    pub(super) fn misses(&self) -> u8 {
        self.misses
    }
}

/// Track a single outstanding probe. The bundled listener echoes its token;
/// accept legacy null pongs until the first tagged response, so an older
/// client can still complete a probe after an update.
#[derive(Default)]
pub(super) struct PongTracker {
    expected: Option<String>,
    tagged_client: bool,
}

impl PongTracker {
    pub(super) fn begin(&mut self, token: String) {
        self.expected = Some(token);
    }

    pub(super) fn clear(&mut self) {
        self.expected = None;
    }

    pub(super) fn accept(&mut self, token: Option<&str>) -> bool {
        let Some(expected) = &self.expected else {
            return false;
        };
        match token {
            Some(token) if token == expected => self.tagged_client = true,
            None if !self.tagged_client => {}
            _ => return false,
        }
        self.expected = None;
        true
    }
}

/// Only an explicit trigger can retry a failed creation, and repeated
/// clicks cannot start a tight creation loop.
pub(super) fn creation_retry_ready(
    failed_at: Option<Instant>,
    now: Instant,
    cooldown: Duration,
) -> bool {
    failed_at.is_none_or(|failed| now.saturating_duration_since(failed) >= cooldown)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mount_grace_does_not_consume_bounded_reload_attempts() {
        let mut budget = RetryBudget::new(3);
        for _ in 0..100 {
            assert_eq!(budget.timeout(true), TimeoutDecision::WaitForMount);
        }
        for attempt in 1..=3 {
            assert_eq!(budget.timeout(false), TimeoutDecision::Reload(attempt));
        }
        assert_eq!(budget.timeout(false), TimeoutDecision::GiveUp);
        assert_eq!(budget.timeout(false), TimeoutDecision::GiveUp);
    }

    #[test]
    fn healthy_pong_or_resume_resets_retry_budget() {
        let mut budget = RetryBudget::new(2);
        assert_eq!(budget.timeout(false), TimeoutDecision::Reload(1));
        budget.reset();
        assert_eq!(budget.timeout(false), TimeoutDecision::Reload(1));
    }

    #[test]
    fn transient_miss_requires_consecutive_failures_before_reload() {
        let mut streak = MissStreak::new(2);
        assert!(!streak.record());
        assert_eq!(streak.misses(), 1);
        streak.reset();
        assert!(!streak.record());
        assert!(streak.record());
        assert!(streak.record());
        assert_eq!(MissStreak::new(0).misses(), 0);
        assert!(MissStreak::new(0).record());
    }

    #[test]
    fn delayed_or_wrong_pong_does_not_acknowledge_a_tagged_probe() {
        let mut tracker = PongTracker::default();
        tracker.begin("pod:1".into());
        assert!(!tracker.accept(Some("unrelated:1")));
        assert!(tracker.accept(Some("pod:1")));
        tracker.begin("pod:2".into());
        assert!(!tracker.accept(Some("pod:1")));
        assert!(!tracker.accept(None));
        assert!(tracker.accept(Some("pod:2")));
        assert!(!tracker.accept(Some("pod:2")));
    }

    #[test]
    fn legacy_client_is_supported_until_tagged_response_or_timeout() {
        let mut tracker = PongTracker::default();
        tracker.begin("pod:1".into());
        assert!(tracker.accept(None));
        tracker.begin("pod:2".into());
        tracker.clear();
        assert!(!tracker.accept(None));
        tracker.begin("pod:3".into());
        assert!(tracker.accept(Some("pod:3")));
        tracker.begin("pod:4".into());
        assert!(!tracker.accept(None));
    }

    #[test]
    fn explicit_creation_retry_has_cooldown() {
        let now = Instant::now();
        let cooldown = Duration::from_secs(2);
        assert!(creation_retry_ready(None, now, cooldown));
        assert!(!creation_retry_ready(Some(now), now, cooldown));
        assert!(!creation_retry_ready(
            Some(now),
            now + Duration::from_secs(1),
            cooldown
        ));
        assert!(creation_retry_ready(Some(now), now + cooldown, cooldown));
    }
}
