pub mod processing;

use slu_ipc::{ServiceIpc, messages::SvcAction};

use clap::{Arg, ArgAction, Command};

use crate::{
    SERVICE_DISPLAY_NAME,
    error::Result,
    logger::SluServiceLogger,
    modules::{
        environment::EnvironmentManager, native_wallpaper::NativeWallpaperManager,
        startup::StartupManager, taskbar::TaskbarManager,
    },
    platform,
};

pub struct ServiceSubcommands;
impl ServiceSubcommands {
    pub const INSTALL: &str = "install";
    pub const UNINSTALL: &str = "uninstall";
    pub const STOP: &str = "stop";
}

pub fn get_cli() -> Command {
    Command::new(SERVICE_DISPLAY_NAME)
        .author("Fliex and Seelen UI contributors")
        .about("Aevora Service Command Line Interface.")
        .long_about("Aevora Service Command Line Interface (derived from Seelen UI).")
        .before_help("")
        .after_help("Aevora is an independent derivative of Seelen UI. Upstream: https://github.com/eythaann/Seelen-UI")
        .subcommands([
            Command::new(ServiceSubcommands::INSTALL)
                .about("Installs or repairs the service (elevation required)."),
            Command::new(ServiceSubcommands::UNINSTALL)
                .about("Uninstalls the service (elevation required)."),
            Command::new(ServiceSubcommands::STOP).about("Stops the service."),
        ])
        .args([Arg::new("startup")
            .short('S')
            .long("startup")
            .action(ArgAction::SetTrue)
            .help("Indicates that the app was invoked from the start up action.")])
}

/// Handles the CLI and exits the process with 0 if it should
pub async fn handle_console_client() -> Result<()> {
    let matches = get_cli().get_matches();
    let subcommand = matches.subcommand();

    match subcommand {
        Some((ServiceSubcommands::INSTALL, _)) => {
            EnvironmentManager::instance().add_installation_dir_to_path()?;
            StartupManager::instance().register_service()?;
        }
        Some((ServiceSubcommands::UNINSTALL, _)) => {
            let logging = SluServiceLogger::uninstall_old_logging();
            let path = EnvironmentManager::instance().remove_installation_dir_from_path();
            let task = StartupManager::instance().unregister_service();
            logging.and(path).and(task)?;
        }
        Some((ServiceSubcommands::STOP, _)) => {
            stop_and_recover().await?;
        }
        _ => {}
    }

    if subcommand.is_some() {
        std::process::exit(0);
    }
    Ok(())
}

/// An acknowledged stop only means the service accepted the request, not that
/// its native restoration completed. Wait for exclusive ownership before a
/// repair or uninstall may replace its executable. If it had crashed, recover
/// only recorded Aevora state; never touch a concurrently running legacy shell.
async fn stop_and_recover() -> Result<()> {
    use std::time::Duration;
    let stopped =
        tokio::time::timeout(Duration::from_secs(6), ServiceIpc::send(SvcAction::Stop)).await;
    if !matches!(stopped, Ok(Ok(()))) {
        log::warn!(
            "Service did not acknowledge stop; checking exclusive ownership before recovery"
        );
    }
    for _ in 0..60 {
        if platform::claim_service_instance()? {
            if slu_ipc::identity::legacy_shell_running(
                crate::windows_api::WindowsApi::current_session_id(),
            ) {
                if TaskbarManager::instance().has_persisted_recovery()?
                    || NativeWallpaperManager::has_persisted_recovery()?
                {
                    return Err("Close the legacy desktop shell before restoring Aevora's native desktop state".into());
                }
                return Ok(());
            }
            let cleanup = tokio::task::spawn_blocking(|| {
                let taskbar = TaskbarManager::instance().stop_and_restore();
                let wallpaper = NativeWallpaperManager::instance().stop_and_restore();
                taskbar.and(wallpaper)
            });
            return match tokio::time::timeout(Duration::from_secs(10), cleanup).await {
                Ok(Ok(result)) => result,
                Ok(Err(error)) => Err(error.to_string().into()),
                Err(_) => Err("Native desktop recovery timed out; backups retained".into()),
            };
        }
        tokio::time::sleep(Duration::from_millis(100)).await;
    }
    Err("Aevora service did not release exclusive ownership before the timeout".into())
}
