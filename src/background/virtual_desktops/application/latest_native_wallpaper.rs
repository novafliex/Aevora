// A single worker sends at most one native wallpaper operation at a time.
// Only a successful IPC acknowledgement is considered applied.
pub(super) struct LatestRequest<T> {
    desired: Option<T>,
    applied: Option<T>,
    running: bool,
}

impl<T> Default for LatestRequest<T> {
    fn default() -> Self {
        Self {
            desired: None,
            applied: None,
            running: false,
        }
    }
}

impl<T: Clone + PartialEq> LatestRequest<T> {
    /// Returns true when the caller must start a worker.
    pub(super) fn submit(&mut self, desired: T) -> bool {
        self.desired = Some(desired);
        if !self.running && self.desired != self.applied {
            self.running = true;
            return true;
        }
        false
    }

    pub(super) fn next(&mut self) -> Option<T> {
        if self.desired == self.applied {
            self.running = false;
            return None;
        }
        self.desired.clone()
    }

    /// A failure leaves the actual state unknown. Retry when a newer desire
    /// exists; otherwise stop and allow the next sync event to retry, avoiding
    /// an infinite tight retry loop if the service is unavailable.
    pub(super) fn finish(&mut self, attempted: T, succeeded: bool) -> bool {
        if succeeded {
            self.applied = Some(attempted);
            return true;
        }
        self.applied = None;
        if self.desired.as_ref() == Some(&attempted) {
            self.running = false;
            return false;
        }
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rapid_workspace_changes_coalesce_without_out_of_order_native_writes() {
        let mut requests = LatestRequest::default();
        assert!(requests.submit("a"));
        assert_eq!(requests.next(), Some("a"));
        assert!(!requests.submit("b"));
        assert!(!requests.submit("restore"));
        assert!(requests.finish("a", true));
        assert_eq!(requests.next(), Some("restore"));
        assert!(requests.finish("restore", true));
        assert_eq!(requests.next(), None);
        assert!(!requests.submit("restore"));
    }

    #[test]
    fn failed_acknowledgement_does_not_cache_a_failed_operation() {
        let mut requests = LatestRequest::default();
        assert!(requests.submit("a"));
        assert_eq!(requests.next(), Some("a"));
        assert!(!requests.finish("a", false));
        assert!(requests.submit("a"));
        assert_eq!(requests.next(), Some("a"));
    }

    #[test]
    fn failed_newer_write_may_have_applied_so_previous_desire_is_resent() {
        let mut requests = LatestRequest::default();
        requests.submit("a");
        requests.next();
        requests.finish("a", true);
        requests.next();
        assert!(requests.submit("b"));
        assert_eq!(requests.next(), Some("b"));
        assert!(!requests.submit("a"));
        assert!(requests.finish("b", false));
        assert_eq!(requests.next(), Some("a"));
    }
}
