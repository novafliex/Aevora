use std::{path::PathBuf, time::Duration};

use slu_ipc::{ServiceIpc, messages::SvcAction};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

use crate::{
    app::get_app_handle,
    error::Result,
    get_tokio_handle,
    platform::{shell, startup},
};

use super::service_readiness::wait_until_ready;

pub struct ServicePipe;

impl ServicePipe {
    /// will ignore any response
    pub fn request(message: SvcAction) -> Result<()> {
        get_tokio_handle().spawn(async move {
            if let Err(err) = ServiceIpc::send(message.clone()).await {
                log::error!("Error sending message to service {err}. Message: {message:?}");
            }
        });
        Ok(())
    }

    pub fn request_sync(message: SvcAction) -> Result<()> {
        ServiceIpc::send_blocking(message.clone())?.ok()?;
        Ok(())
    }

    pub async fn is_running() -> bool {
        ServiceIpc::is_ready().await
    }

    async fn wait_ready() -> bool {
        wait_until_ready(
            Duration::from_secs(10),
            Duration::from_millis(150),
            Self::is_running,
        )
        .await
    }

    pub fn service_path() -> Result<PathBuf> {
        Ok(std::env::current_exe()?.with_file_name(slu_ipc::identity::SERVICE_EXE))
    }

    // Installer/task scheduler launch is asynchronous. Never assume the
    // service is ready just because Task Scheduler accepted the request.
    pub async fn start_service() -> Result<()> {
        let service_path = Self::service_path()?;
        match startup::launch_service(&service_path) {
            Ok(()) => {
                if Self::wait_ready().await {
                    return Ok(());
                }
                log::warn!("Scheduled service launch was accepted, but IPC did not become ready");
            }
            Err(error) => log::debug!("Can not start service via startup entry: {error}"),
        }

        // Avoid launching a duplicate if the scheduled service became ready
        // at the end of the grace interval.
        if Self::is_running().await {
            return Ok(());
        }
        let launch = || shell::execute(&service_path.to_string_lossy(), None, None, true);
        if let Err(error) = launch() {
            log::error!("First attempt to start service failed: {error}");
            let try_again = get_app_handle()
                .dialog()
                .message(t!("service.not_running_description"))
                .title(t!("service.not_running"))
                .kind(MessageDialogKind::Info)
                .buttons(MessageDialogButtons::OkCustom(
                    t!("service.not_running_ok").to_string(),
                ))
                .blocking_show();
            if !try_again {
                return Err(error);
            }
            // A successful explicit retry must continue to the readiness
            // check instead of returning the original launch error.
            launch()?;
        }

        if !Self::wait_ready().await {
            get_app_handle()
                .dialog()
                .message(t!("service.not_running_description"))
                .title(t!("service.not_running"))
                .kind(MessageDialogKind::Info)
                .buttons(MessageDialogButtons::Ok)
                .blocking_show();
            return Err("Service not running".into());
        }
        Ok(())
    }
}
