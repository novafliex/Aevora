mod debugger;
mod self_pipe;
mod service_readiness;
pub mod shortcuts;
mod svc_pipe;
mod uri;

pub use self_pipe::SelfPipe;
pub use svc_pipe::ServicePipe;

use std::sync::atomic::Ordering;

use slu_ipc::{AppIpc, commands::AppCommand, messages::AppMessage};

use crate::{
    error::Result,
    resources::cli as resources_cli,
    virtual_desktops::cli as vd_cli,
    widgets::{
        cli as widget_cli, popups::cli as popups_cli, show_settings,
        task_switcher::cli as task_switcher_cli, wallpaper_manager::cli as wallpaper_cli,
        weg::cli as weg_cli, window_manager::cli as wm_cli,
    },
};

/// WARNING: aevora.exe CLI commands are deprecated.
///
/// Use `aevora-cli` instead.
#[derive(Debug, clap::Parser)]
#[command(version, name = "Aevora")]
struct MainCli {
    #[arg(long, default_value_t)]
    silent: bool,
    #[arg(long, default_value_t)]
    verbose: bool,
    /// Path or URI to open (e.g. from the Windows protocol handler).
    uri: Option<String>,
}

/// Called at startup by the main executable. If a URI is present it is forwarded
/// to the running instance via IPC and the process exits; otherwise returns Ok(())
/// so normal app startup continues.
pub async fn handle_console_client() -> Result<bool> {
    use clap::Parser;
    let cli = match MainCli::try_parse() {
        Ok(cli) => cli,
        Err(e) => e.exit(),
    };

    if cli.silent {
        crate::SILENT.store(true, Ordering::SeqCst);
    }
    if cli.verbose {
        crate::VERBOSE.store(true, Ordering::SeqCst);
        println!("Received args: {:#?}", std::env::args().collect::<Vec<_>>());
        println!("Parsed CLI: {cli:#?}");
    }

    if let Some(uri) = cli.uri {
        if matches!(uri.as_str(), "aevora://settings" | "aevora://settings/") {
            // The single-instance check forwards to Settings on warm starts.
            return Ok(true);
        }
        AppIpc::send(AppMessage::OpenUri(uri))
            .await
            .map_err(|_| "Can't establish connection, ensure Aevora is running.")?;
        std::process::exit(0);
    }

    Ok(false)
}

pub async fn process_app_command(cmd: AppCommand) -> Result<()> {
    match cmd {
        AppCommand::Settings => {
            show_settings()?;
        }
        AppCommand::VirtualDesk(command) => {
            vd_cli::process(command)?;
        }
        AppCommand::Debugger(command) => {
            debugger::process(command)?;
        }
        AppCommand::WindowManager(command) => {
            wm_cli::process(command)?;
        }
        AppCommand::Weg(command) => {
            weg_cli::process(command)?;
        }
        AppCommand::Widget(command) => {
            widget_cli::run(command)?;
        }
        AppCommand::Resource(command) => {
            resources_cli::process(command).await?;
        }
        AppCommand::Popup(command) => {
            popups_cli::process(command)?;
        }
        AppCommand::TaskSwitcher(command) => {
            task_switcher_cli::process(command)?;
        }
        AppCommand::Wallpaper(command) => {
            wallpaper_cli::process(command)?;
        }
        AppCommand::ToggleShortcutsPause => {
            shortcuts::toggle_pause()?;
        }
        AppCommand::Desktop(command) => match command.subcommand {
            slu_ipc::commands::DesktopSubCommand::Aevora => {
                crate::aevora_tray::set_aevora_desktop(true)?;
            }
            slu_ipc::commands::DesktopSubCommand::Windows => {
                crate::aevora_tray::set_aevora_desktop(false)?;
            }
        },

        // deferred so the IPC response reaches the client before the process goes down
        AppCommand::Quit => {
            tokio::spawn(async {
                tokio::time::sleep(std::time::Duration::from_millis(100)).await;
                crate::tauri_handlers::Handlers::app_exit();
            });
        }
        AppCommand::Restart => {
            tokio::spawn(async {
                tokio::time::sleep(std::time::Duration::from_millis(100)).await;
                crate::tauri_handlers::Handlers::app_restart();
            });
        }
        _ => {
            return Err("Command does not support instance execution".into());
        }
    }
    Ok(())
}
