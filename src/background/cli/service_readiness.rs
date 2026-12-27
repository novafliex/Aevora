//! A successful launch request is not a successful service connection.
use std::{future::Future, time::Duration};
use tokio::time::{Instant, sleep, timeout_at};

pub(super) async fn wait_until_ready<F, Probe>(
    timeout: Duration,
    interval: Duration,
    mut probe: F,
) -> bool
where
    F: FnMut() -> Probe,
    Probe: Future<Output = bool>,
{
    let deadline = Instant::now() + timeout;
    loop {
        if Instant::now() >= deadline {
            return false;
        }
        match timeout_at(deadline, probe()).await {
            Ok(true) => return true,
            Ok(false) => {}
            Err(_) => return false,
        }
        let remaining = deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            return false;
        }
        sleep(interval.min(remaining)).await;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;

    #[tokio::test]
    async fn service_already_ready_does_not_wait() {
        let count = Cell::new(0);
        assert!(
            wait_until_ready(Duration::from_secs(1), Duration::from_millis(100), || {
                count.set(count.get() + 1);
                std::future::ready(true)
            })
            .await
        );
        assert_eq!(count.get(), 1);
    }

    #[tokio::test]
    async fn scheduled_launch_may_take_several_probes_to_become_ready() {
        let count = Cell::new(0);
        assert!(
            wait_until_ready(Duration::from_secs(1), Duration::from_millis(1), || {
                count.set(count.get() + 1);
                std::future::ready(count.get() == 3)
            })
            .await
        );
        assert_eq!(count.get(), 3);
    }

    #[tokio::test]
    async fn unresponsive_probe_is_bounded_by_one_overall_deadline() {
        let start = Instant::now();
        assert!(
            !wait_until_ready(Duration::from_millis(20), Duration::from_millis(1), || {
                std::future::pending::<bool>()
            })
            .await
        );
        assert!(start.elapsed() < Duration::from_secs(2));
    }
}
