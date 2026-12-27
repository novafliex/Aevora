//! A service response can schedule a final action after the reply attempt.
//! In particular, stopping the recovery service must not race its own ACK.
use std::future::Future;

use crate::{error::Result, messages::IpcResponse};

pub struct ServiceReply {
    response: IpcResponse,
    after_response: Option<Box<dyn FnOnce() + Send>>,
}

impl ServiceReply {
    pub fn new(response: IpcResponse) -> Self {
        Self {
            response,
            after_response: None,
        }
    }

    pub fn after_response(response: IpcResponse, action: impl FnOnce() + Send + 'static) -> Self {
        Self {
            response,
            after_response: Some(Box::new(action)),
        }
    }

    pub(crate) async fn deliver<F, Fut>(self, send: F) -> Result<()>
    where
        F: FnOnce(IpcResponse) -> Fut,
        Fut: Future<Output = Result<()>>,
    {
        let result = send(self.response).await;
        // A client disconnect must not cancel a deliberate stop; once the
        // bounded response attempt has finished, the service can exit.
        if let Some(action) = self.after_response {
            action();
        }
        result
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    };

    #[tokio::test]
    async fn after_response_action_cannot_run_before_acknowledgement_attempt() {
        let exited = Arc::new(AtomicBool::new(false));
        let action = exited.clone();
        let reply = ServiceReply::after_response(IpcResponse::Success, move || {
            action.store(true, Ordering::SeqCst);
        });
        reply
            .deliver(|response| async {
                assert!(response.ok().is_ok());
                assert!(!exited.load(Ordering::SeqCst));
                tokio::task::yield_now().await;
                assert!(!exited.load(Ordering::SeqCst));
                Ok(())
            })
            .await
            .unwrap();
        assert!(exited.load(Ordering::SeqCst));
    }

    #[tokio::test]
    async fn deliberate_stop_still_runs_after_failed_response_delivery() {
        let exited = Arc::new(AtomicBool::new(false));
        let action = exited.clone();
        let result = ServiceReply::after_response(IpcResponse::Success, move || {
            action.store(true, Ordering::SeqCst);
        })
        .deliver(|_| async { Err(std::io::Error::other("synthetic disconnected client").into()) })
        .await;
        assert!(result.is_err());
        assert!(exited.load(Ordering::SeqCst));
    }
}
