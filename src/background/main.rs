// Prevents additional console window on Windows in release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
#![feature(never_type)]

mod aevora_appearance;
mod aevora_config;
mod desktop_template;
mod aevora_desktop;
mod aevora_quick_settings;
mod aevora_system;
mod aevora_tray;
mod aevora_wallpaper;
mod app;
mod backups;
mod cli;
mod error;
mod exposed;
mod logger;
mod migrations;
mod native_ui;
mod platform;
mod resources;
mod server;
mod session;
mod state;
mod system_modules;
mod tauri_context;
mod tauri_handlers;
mod tauri_plugins;
mod telemetry;
mod user_exit;
mod utils;
mod virtual_desktops;
mod widgets;
#[cfg(windows)]
mod windows_api;

#[macro_use]
extern crate rust_i18n;
i18n!("background/i18n", fallback = "en");

use std::sync::{OnceLock, atomic::AtomicBool};

use app::SeelenUI;
use cli::{SelfPipe, ServicePipe, handle_console_client};
use error::Result;
use logger::SeelenLogger;
use slu_ipc::{ServiceIpc, messages::SvcAction};
use tauri_handlers::register_invoke_handler;
use tauri_plugins::register_plugins;
use utils::integrity::{is_already_running, print_initial_information, warn_if_elevated};

use crate::{app::get_app_handle, error::ResultLogExt, utils::constants::SEELEN_COMMON};

static APP_HANDLE: OnceLock<tauri::AppHandle<tauri::Wry>> = OnceLock::new();
static TOKIO_RUNTIME_HANDLE: OnceLock<tokio::runtime::Handle> = OnceLock::new();

static SILENT: AtomicBool = AtomicBool::new(false);
static VERBOSE: AtomicBool = AtomicBool::new(false);
static USER_EXIT: user_exit::ExitHandshake = user_exit::ExitHandshake::new();

pub fn is_local_dev() -> bool {
    cfg!(dev)
}

pub fn get_tokio_handle() -> &'static tokio::runtime::Handle {
    TOKIO_RUNTIME_HANDLE
        .get()
        .expect("Tokio runtime was not initialized")
}

#[tokio::main]
async fn main() -> std::process::ExitCode {
    if let Err(err) = SeelenLogger::init() {
        let fallback = std::env::temp_dir().join("aevora-logger-error.log");
        let message =
            format!("Failed to initialize logger: {err:?}; continuing application startup");
        let _ = std::fs::write(&fallback, &message);
        eprintln!("{message}");
        // Log rotation or storage failures should not trigger the service's
        // repeated-crash recovery path before Aevora can even start.
    }

    let open_settings = match handle_console_client().await {
        Ok(open_settings) => open_settings,
        Err(err) => {
            log::error!("Failed to execute command: {err:?}");
            return std::process::ExitCode::from(1);
        }
    };

    if is_already_running() {
        SelfPipe::request_open_settings().await.log_error();
        return std::process::ExitCode::from(0);
    }

    if slu_ipc::identity::legacy_shell_running(windows_api::WindowsApi::current_session_id()) {
        use windows::Win32::UI::WindowsAndMessaging::{MB_ICONWARNING, MessageBoxW};
        use windows::core::w;
        unsafe {
            MessageBoxW(
                None,
                w!(
                    "Exit Seelen UI or legacy Aevora before starting Aevora.\n请先退出 Seelen UI 或旧版 Aevora。"
                ),
                w!("Aevora"),
                MB_ICONWARNING,
            );
        }
        return std::process::ExitCode::from(1);
    }

    TOKIO_RUNTIME_HANDLE
        .set(tokio::runtime::Handle::current())
        .expect("Failed to set runtime handle");

    rust_i18n::set_locale(&seelen_core::state::Settings::get_app_language());

    let mut app_builder = tauri::Builder::default();
    app_builder = register_plugins(app_builder);
    app_builder = register_invoke_handler(app_builder);

    // if no custom runtime is present, the app will use the installed with the system
    #[cfg(windows)]
    if let Some(path) = crate::platform::info::get_fixed_runtime_path() {
        unsafe { std::env::set_var("WEBVIEW2_BROWSER_EXECUTABLE_FOLDER", path) };
    }

    let app = app_builder
        .setup(move |app| {
            APP_HANDLE.set(app.handle().to_owned()).unwrap();
            tokio::spawn(async move {
                let handle = get_app_handle();
                if let Err(err) = crate::measure!("Setup", setup(handle, open_settings).await) {
                    log::error!("Error while setting up: {err:?}");
                    handle.exit(1);
                }
            });
            Ok(())
        })
        .build(tauri_context::get_context())
        .expect("Error while building tauri application");

    // share the current runtime with Tauri
    tauri::async_runtime::set(tokio::runtime::Handle::current());

    let exit_code = app.run_return(app_callback);
    std::process::ExitCode::from(exit_code as u8)
}

async fn setup(app_handle: &tauri::AppHandle<tauri::Wry>, open_settings: bool) -> Result<()> {
    print_initial_information();
    create_main_folders()?;

    SelfPipe::start_listener()?;
    if !ServicePipe::is_running().await {
        ServicePipe::start_service().await?;
    }

    if let Err(err) = utils::integrity::validate_webview_runtime() {
        match err {
            utils::integrity::IntegrityError::WebviewRuntimeNotInstalled => {
                utils::integrity::show_not_installed_dialog(get_app_handle())?;
            }
            utils::integrity::IntegrityError::WebviewRuntimeOutdated => {
                utils::integrity::show_outdated_dialog(get_app_handle())?;
            }
        }
        return Err(format!("Integrity check failed: {err:?}").into());
    }

    if let Err(err) = crate::measure!(
        "Integrity check",
        utils::integrity::ensure_bundle_files_integrity(get_app_handle()).await
    ) {
        utils::integrity::show_bundle_integrity_dialog(get_app_handle());
        return Err(err);
    }

    SeelenUI::pre_start().await?;
    SeelenUI::start().await?;
    let first_launch = desktop_template::is_new_install();
    let entered = desktop_template::enter();
    let show_guide = first_launch && entered.is_ok();
    entered.log_error();
    if show_guide {
        widgets::show_first_run_guide().log_error();
    } else if open_settings {
        widgets::show_settings().log_error();
    }

    warn_if_elevated(app_handle);
    telemetry::start_telemetry();
    backups::infrastructure::start_backup_sync();
    Ok(())
}

fn create_main_folders() -> Result<()> {
    std::fs::create_dir_all(SEELEN_COMMON.app_temp_dir())?;
    std::fs::create_dir_all(SEELEN_COMMON.app_data_dir())?;
    std::fs::create_dir_all(SEELEN_COMMON.app_cache_dir())?;

    std::fs::create_dir_all(SEELEN_COMMON.user_themes_path())?;
    std::fs::create_dir_all(SEELEN_COMMON.user_icons_path())?;
    std::fs::create_dir_all(SEELEN_COMMON.user_wallpapers_path())?;
    std::fs::create_dir_all(SEELEN_COMMON.user_sounds_path())?;
    std::fs::create_dir_all(SEELEN_COMMON.user_plugins_path())?;
    std::fs::create_dir_all(SEELEN_COMMON.user_widgets_path())?;
    Ok(())
}

fn app_callback(handle: &tauri::AppHandle<tauri::Wry>, event: tauri::RunEvent) {
    match event {
        tauri::RunEvent::WindowEvent {
            label,
            event: tauri::WindowEvent::Destroyed,
            ..
        } => {
            server::events::revoke(&label);
        }
        tauri::RunEvent::Ready => {
            log::info!("Tauri Application is ready.");
        }
        tauri::RunEvent::Resumed => {
            log::info!("Tauri Event Loop was resumed.");
        }
        tauri::RunEvent::ExitRequested { api, code, .. } => match code {
            Some(0) if !USER_EXIT.is_complete() => {
                // Keep the runtime alive until the stop request is acknowledged
                // or times out. Previously fire-and-forget could be dropped on
                // exit, and the watchdog interpreted a deliberate quit as a crash.
                api.prevent_exit();
                if USER_EXIT.begin() {
                    crate::aevora_tray::begin_exit();
                    let handle = (*handle).clone();
                    get_tokio_handle().spawn(async move {
                        match tokio::time::timeout(
                            std::time::Duration::from_secs(6),
                            ServiceIpc::send(SvcAction::Stop),
                        )
                        .await
                        {
                            Ok(Ok(())) => {}
                            Ok(Err(error)) => {
                                log::warn!("Could not acknowledge service stop: {error:?}")
                            }
                            Err(_) => {
                                log::warn!("Service stop acknowledgement timed out during exit")
                            }
                        }
                        USER_EXIT.complete();
                        handle.exit(0);
                    });
                }
            }
            Some(_) => {}
            // prevent close background on webview windows closing
            None => api.prevent_exit(),
        },
        tauri::RunEvent::Exit => {
            crate::virtual_desktops::flush_storage_on_exit().log_error();
            crate::widgets::window_manager::flush_storage_on_exit().log_error();
            crate::aevora_tray::shutdown();
            crate::native_ui::shutdown();
            crate::system_modules::app_previews::clear_native_previews();
            log::info!("───────────────────── Exiting Aevora ─────────────────────");
        }
        _ => {}
    }
}
