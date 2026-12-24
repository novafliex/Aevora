//! Native Windows desktop wallpaper control for Aevora settings (personal wallpaper picker).
//! Uses IDesktopWallpaper so changes are real, persistent and apply to every monitor.

use std::{
    fs,
    path::{Path, PathBuf},
};

use serde::{Deserialize, Serialize};
use slu_utils::windows::{Com, WindowsString};
use windows::{
    Win32::UI::Shell::{
        DESKTOP_WALLPAPER_POSITION, DWPOS_CENTER, DWPOS_FILL, DWPOS_FIT, DWPOS_SPAN,
        DWPOS_STRETCH, DWPOS_TILE, DesktopWallpaper, IDesktopWallpaper,
    },
    core::{PCWSTR, PWSTR},
};

use crate::{error::Result, utils::constants::SEELEN_COMMON};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WallpaperInfo {
    path: String,
    position: String,
    has_backup: bool,
    backup_path: Option<String>,
    error: Option<String>,
}

#[derive(Serialize, Deserialize, Clone)]
struct WallpaperBackup {
    path: String,
    position: i32,
}

fn backup_file() -> PathBuf {
    SEELEN_COMMON.app_data_dir().join("aevora-wallpaper.json")
}

fn read_backup() -> Option<WallpaperBackup> {
    let bytes = fs::read(backup_file()).ok()?;
    serde_json::from_slice(&bytes).ok()
}

fn take_pwstr(ptr: PWSTR) -> String {
    if ptr.is_null() {
        return String::new();
    }
    let value = unsafe { ptr.to_string() }.unwrap_or_default();
    Com::task_mem_free(ptr.0 as _);
    value
}

fn position_from_name(name: &str) -> i32 {
    match name.trim().to_ascii_lowercase().as_str() {
        "center" => DWPOS_CENTER.0,
        "tile" => DWPOS_TILE.0,
        "stretch" => DWPOS_STRETCH.0,
        "fit" => DWPOS_FIT.0,
        "span" => DWPOS_SPAN.0,
        _ => DWPOS_FILL.0,
    }
}

fn position_name(value: i32) -> &'static str {
    match value {
        v if v == DWPOS_CENTER.0 => "center",
        v if v == DWPOS_TILE.0 => "tile",
        v if v == DWPOS_STRETCH.0 => "stretch",
        v if v == DWPOS_FIT.0 => "fit",
        v if v == DWPOS_SPAN.0 => "span",
        _ => "fill",
    }
}

fn current(api: &IDesktopWallpaper) -> Result<(String, i32)> {
    let mut path = take_pwstr(unsafe { api.GetWallpaper(PCWSTR::null())? });
    if path.is_empty() {
        // Per-monitor wallpapers (or some Windows 11 setups) return nothing for NULL,
        // so try each connected monitor and keep the first existing image.
        let count = unsafe { api.GetMonitorDevicePathCount() }.unwrap_or(0);
        for index in 0..count {
            let Ok(monitor) = (unsafe { api.GetMonitorDevicePathAt(index) }) else {
                continue;
            };
            let monitor = take_pwstr(monitor);
            if monitor.is_empty() {
                continue;
            }
            let wide_monitor = WindowsString::from_str(&monitor);
            if let Ok(wallpaper) = unsafe { api.GetWallpaper(wide_monitor.as_pcwstr()) } {
                let candidate = take_pwstr(wallpaper);
                if !candidate.is_empty() && Path::new(&candidate).is_file() {
                    path = candidate;
                    break;
                }
            }
        }
    }
    if path.is_empty()
        && let Ok(appdata) = std::env::var("APPDATA")
    {
        // Last-resort preview target for configurations where the shell only exposes
        // its transcoded copy (never used to overwrite the original unless the user set it).
        let transcoded = Path::new(&appdata)
            .join("Microsoft")
            .join("Windows")
            .join("Themes")
            .join("TranscodedWallpaper");
        if transcoded.is_file() {
            path = transcoded.to_string_lossy().to_string();
        }
    }
    let position = unsafe { api.GetPosition()? }.0;
    Ok((path, position))
}

impl crate::tauri_handlers::Handlers {
    pub fn aevora_wallpaper_get() -> String {
        let result = Com::run_with_context(|| -> Result<(String, i32)> {
            let api: IDesktopWallpaper = Com::create_instance(&DesktopWallpaper)?;
            current(&api)
        });
        let info = match result {
            Ok((path, position)) => {
                let backup = read_backup();
                WallpaperInfo {
                    path,
                    position: position_name(position).to_string(),
                    has_backup: backup.is_some(),
                    backup_path: backup.map(|b| b.path),
                    error: None,
                }
            }
            Err(error) => WallpaperInfo {
                path: String::new(),
                position: "fill".into(),
                has_backup: read_backup().is_some(),
                backup_path: read_backup().map(|b| b.path),
                error: Some(error.to_string()),
            },
        };
        serde_json::to_string(&info).unwrap_or_default()
    }

    pub fn aevora_wallpaper_set(path: String, position: String) -> Result<()> {
        let file = Path::new(&path);
        if !file.is_file() {
            return Err("Wallpaper file does not exist".into());
        }
        let extension = file
            .extension()
            .and_then(|value| value.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();
        if !matches!(extension.as_str(), "jpg" | "jpeg" | "png" | "bmp" | "gif" | "webp") {
            return Err("Unsupported wallpaper image type".into());
        }

        Com::run_with_context(|| -> Result<()> {
            let api: IDesktopWallpaper = Com::create_instance(&DesktopWallpaper)?;

            // Keep the first original wallpaper as the restore target.
            if read_backup().is_none() {
                let (original_path, original_position) = current(&api)?;
                if !original_path.is_empty() && Path::new(&original_path).is_file() {
                    let backup = WallpaperBackup { path: original_path, position: original_position };
                    if let Some(parent) = backup_file().parent() {
                        let _ = fs::create_dir_all(parent);
                    }
                    fs::write(backup_file(), serde_json::to_vec_pretty(&backup)?)?;
                }
            }

            let wide_path = WindowsString::from_str(&path);
            unsafe {
                api.SetPosition(DESKTOP_WALLPAPER_POSITION(position_from_name(&position)))?;
                api.SetWallpaper(PCWSTR::null(), wide_path.as_pcwstr())?;
            }
            Ok(())
        })
    }

    pub fn aevora_wallpaper_reset() -> Result<()> {
        let Some(backup) = read_backup() else {
            return Ok(());
        };
        Com::run_with_context(|| -> Result<()> {
            let api: IDesktopWallpaper = Com::create_instance(&DesktopWallpaper)?;
            unsafe {
                api.SetPosition(DESKTOP_WALLPAPER_POSITION(backup.position))?;
                if Path::new(&backup.path).is_file() {
                    let wide_path = WindowsString::from_str(&backup.path);
                    api.SetWallpaper(PCWSTR::null(), wide_path.as_pcwstr())?;
                }
            }
            Ok(())
        })?;
        let _ = fs::remove_file(backup_file());
        Ok(())
    }
}
