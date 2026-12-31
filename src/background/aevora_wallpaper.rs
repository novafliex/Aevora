//! Native Windows desktop wallpaper control for Aevora settings (personal wallpaper picker).
//! Use IDesktopWallpaper device paths for targeted writes. Windows fit mode is global.

use std::{
    fs,
    path::{Path, PathBuf},
};

use serde::{Deserialize, Serialize};
use slu_utils::windows::{Com, WindowsString};
use windows::{
    Win32::UI::Shell::{
        DESKTOP_WALLPAPER_POSITION, DWPOS_CENTER, DWPOS_FILL, DWPOS_FIT, DWPOS_SPAN, DWPOS_STRETCH,
        DWPOS_TILE, DesktopWallpaper, IDesktopWallpaper,
    },
    core::{PCWSTR, PWSTR},
};

use crate::{error::Result, utils::constants::SEELEN_COMMON};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct WallpaperInfo {
    bounds: Vec<serde_json::Value>,
    screens: Vec<DisplayImage>,
    path: String,
    bytes: Option<u64>,
    position: String,
    has_backup: bool,
    backup_path: Option<String>,
    error: Option<String>,
}

#[derive(Serialize, Deserialize, Clone)]
struct WallpaperBackup {
    path: String,
    position: i32,
    /// Private copy of the original image so restoring still works if another app
    /// (wallpaper rotators, photo managers, cleanup tools) removes or moves the source.
    copy_path: Option<String>,
}

impl WallpaperBackup {
    /// Returns the best existing restore target: the original path first, then the private copy.
    fn restore_target(&self) -> Option<PathBuf> {
        if Path::new(&self.path).is_file() {
            return Some(PathBuf::from(&self.path));
        }
        self.copy_path
            .as_deref()
            .map(PathBuf::from)
            .filter(|path| path.is_file())
    }
}

fn backup_file() -> PathBuf {
    SEELEN_COMMON.app_data_dir().join("aevora-wallpaper.json")
}

fn read_backup() -> Option<WallpaperBackup> {
    let bytes = fs::read(backup_file()).ok()?;
    serde_json::from_slice(&bytes).ok()
}

fn save_private_copy(original: &Path) -> Option<PathBuf> {
    if !original.is_file() {
        return None;
    }
    let extension = original
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| value.to_ascii_lowercase())
        .filter(|value| {
            matches!(
                value.as_str(),
                "jpg" | "jpeg" | "png" | "bmp" | "gif" | "webp"
            )
        })
        .unwrap_or_else(|| "jpg".to_string());
    let target = SEELEN_COMMON
        .app_data_dir()
        .join("data")
        .join(format!("aevora-wallpaper-original.{extension}"));
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).ok()?;
    }
    fs::copy(original, &target).ok()?;
    Some(target)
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

#[derive(Serialize)]
struct DisplayImage {
    id: String,
    x: i32,
    y: i32,
    width: i32,
    height: i32,
    path: String,
    restore: bool,
    primary: bool,
    managed: bool,
}

fn displays(api: &IDesktopWallpaper) -> Result<Vec<DisplayImage>> {
    let mut output = Vec::new();
    for index in 0..unsafe { api.GetMonitorDevicePathCount()? } {
        let id = take_pwstr(unsafe { api.GetMonitorDevicePathAt(index)? });
        if id.is_empty() {
            continue;
        }
        let wide = WindowsString::from_str(&id);
        let Ok(rect) = (unsafe { api.GetMonitorRECT(wide.as_pcwstr()) }) else {
            continue;
        };
        if rect.right <= rect.left || rect.bottom <= rect.top {
            continue;
        }
        let mut path = take_pwstr(unsafe { api.GetWallpaper(wide.as_pcwstr())? });
        let primary = rect.left == 0 && rect.top == 0;
        let mut managed = false;
        for device in crate::platform::monitor::Monitor::enumerate()? {
            let area = device.rect()?;
            if area.left != rect.left || area.top != rect.top {
                continue;
            }
            let monitor_id = device.stable_id()?;
            managed = crate::state::FULL_STATE.load().is_widget_enable_on_monitor(
                &seelen_core::resource::WidgetId::known_wall(),
                &monitor_id,
            );
            if managed {
                path = crate::virtual_desktops::native_wallpaper::static_wallpaper_for(monitor_id)
                    .map(|file| file.to_string_lossy().into_owned())
                    .unwrap_or_default();
            }
            break;
        }
        let restore = monitor_backup(&id).is_file();
        output.push(DisplayImage {
            id,
            primary,
            managed,
            x: rect.left,
            y: rect.top,
            width: rect.right - rect.left,
            height: rect.bottom - rect.top,
            path,
            restore,
        });
    }
    Ok(output)
}

fn monitor_backup(id: &str) -> PathBuf {
    use std::hash::{DefaultHasher, Hash, Hasher};
    let mut key = DefaultHasher::new();
    id.hash(&mut key);
    backup_file().with_file_name(format!("wallpaper-{:016x}.json", key.finish()))
}

// Windows exposes one global fit mode. Never change it during a targeted write.
fn write_display(api: &IDesktopWallpaper, id: &str, image: Option<&str>) -> Result<()> {
    let connected = displays(api)?;
    let screen = connected
        .iter()
        .find(|entry| entry.id == id)
        .ok_or("Display disconnected. Refresh the display list.")?;
    if screen.managed {
        return Err("Pause the wallpaper manager on this display first".into());
    }
    let record = monitor_backup(id);
    let path = match image {
        Some(path) => {
            if !record.exists() && Path::new(&screen.path).is_file() {
                if let Some(parent) = record.parent() {
                    fs::create_dir_all(parent)?;
                }
                crate::utils::atomic_write_file(
                    &record,
                    &serde_json::to_vec(&(id, &screen.path))?,
                )?;
            }
            path.to_owned()
        }
        None => {
            let (saved_id, original): (String, String) =
                serde_json::from_slice(&fs::read(&record)?)?;
            if saved_id != id || !Path::new(&original).is_file() {
                return Err("The original image is unavailable on this display.".into());
            }
            original
        }
    };
    let monitor = WindowsString::from_str(id);
    let target = WindowsString::from_str(&path);
    let expected = Path::new(&path).canonicalize()?;
    unsafe {
        api.SetWallpaper(monitor.as_pcwstr(), target.as_pcwstr())?;
    }
    let verify = || -> Result<()> {
        let applied = take_pwstr(unsafe { api.GetWallpaper(monitor.as_pcwstr())? });
        if Path::new(&applied).canonicalize()? != expected {
            return Err("Wallpaper readback failed for selected display".into());
        }
        Ok(())
    };
    if let Err(error) = verify() {
        if Path::new(&screen.path).is_file() {
            let previous = WindowsString::from_str(&screen.path);
            unsafe {
                api.SetWallpaper(monitor.as_pcwstr(), previous.as_pcwstr())?;
            }
        }
        return Err(error);
    }
    if image.is_none() {
        fs::remove_file(record)?;
    }
    Ok(())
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
        let result = Com::run_with_context(|| -> Result<(String, i32, Vec<DisplayImage>)> {
            let api: IDesktopWallpaper = Com::create_instance(&DesktopWallpaper)?;
            let (path, mode) = current(&api)?;
            Ok((path, mode, displays(&api)?))
        });
        let backup = read_backup();
        let backup_path = backup.as_ref().and_then(|item| {
            item.restore_target()
                .map(|target| target.to_string_lossy().to_string())
        });
        let info = match result {
            Ok((path, position, screens)) => {
                let path =
                    if crate::virtual_desktops::native_wallpaper::is_wall_enabled_on_primary() {
                        crate::virtual_desktops::native_wallpaper::primary_static_wallpaper()
                            .map(|p| p.to_string_lossy().into_owned())
                            .unwrap_or_default()
                    } else {
                        path
                    };
                let bytes = if path.is_empty() {
                    None
                } else {
                    fs::metadata(&path).ok().map(|meta| meta.len())
                };
                WallpaperInfo {
                    bounds: crate::aevora_desktop::preview_bounds(),
                    screens,
                    path,
                    bytes,
                    position: position_name(position).to_string(),
                    has_backup: backup_path.is_some(),
                    backup_path,
                    error: None,
                }
            }
            Err(error) => WallpaperInfo {
                bounds: Vec::new(),
                screens: Vec::new(),
                path: String::new(),
                bytes: None,
                position: "fill".into(),
                has_backup: backup_path.is_some(),
                backup_path,
                error: Some(error.to_string()),
            },
        };
        serde_json::to_string(&info).unwrap_or_default()
    }

    pub fn aevora_wallpaper_set(
        path: String,
        position: String,
        monitor: Option<String>,
    ) -> Result<()> {
        let file = Path::new(&path);
        if !file.is_file() {
            return Err("Wallpaper file does not exist".into());
        }
        let extension = file
            .extension()
            .and_then(|value| value.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();
        if !matches!(
            extension.as_str(),
            "jpg" | "jpeg" | "png" | "bmp" | "gif" | "webp"
        ) {
            return Err("Unsupported wallpaper image type".into());
        }

        if image::image_dimensions(file).is_err() {
            return Err("Cannot read wallpaper image".into());
        }
        Com::run_with_context(|| -> Result<()> {
            let api: IDesktopWallpaper = Com::create_instance(&DesktopWallpaper)?;

            if let Some(id) = monitor.as_deref() {
                return write_display(&api, id, Some(&path));
            }
            if displays(&api)?.len() > 1 {
                return Err("Select a display before changing the wallpaper".into());
            }
            // Keep the first original wallpaper as the restore target. A stale record with
            // no surviving file is replaced instead of blocking future restores.
            let has_valid_backup =
                read_backup().is_some_and(|backup| backup.restore_target().is_some());
            if !has_valid_backup {
                let (original_path, original_position) = current(&api)?;
                let original_file = Path::new(&original_path);
                if !original_path.is_empty() && original_file.is_file() {
                    let copy_path = save_private_copy(original_file)
                        .map(|target| target.to_string_lossy().to_string());
                    let backup = WallpaperBackup {
                        path: original_path,
                        position: original_position,
                        copy_path,
                    };
                    if let Some(parent) = backup_file().parent() {
                        let _ = fs::create_dir_all(parent);
                    }
                    crate::utils::atomic_write_file(
                        &backup_file(),
                        &serde_json::to_vec_pretty(&backup)?,
                    )?;
                }
            }

            let (before, old_position) = current(&api)?;
            let target = position_from_name(&position);
            let wide_path = WindowsString::from_str(&path);
            let result = (|| -> Result<()> {
                unsafe {
                    api.SetPosition(DESKTOP_WALLPAPER_POSITION(target))?;
                    api.SetWallpaper(PCWSTR::null(), wide_path.as_pcwstr())?;
                }
                let (actual, mode) = current(&api)?;
                if mode != target || Path::new(&actual).canonicalize()? != file.canonicalize()? {
                    return Err("Windows did not apply the selected wallpaper or position".into());
                }
                Ok(())
            })();
            if result.is_err() {
                unsafe {
                    api.SetPosition(DESKTOP_WALLPAPER_POSITION(old_position))?;
                    if Path::new(&before).is_file() {
                        let previous = WindowsString::from_str(&before);
                        api.SetWallpaper(PCWSTR::null(), previous.as_pcwstr())?;
                    }
                }
            }
            result
        })
    }

    pub fn aevora_wallpaper_reset(monitor: Option<String>) -> Result<()> {
        if let Some(id) = monitor {
            return Com::run_with_context(|| -> Result<()> {
                let api: IDesktopWallpaper = Com::create_instance(&DesktopWallpaper)?;
                write_display(&api, &id, None)
            });
        }
        let Some(backup) = read_backup() else {
            return Ok(());
        };
        // Prefer the original file. If another app (e.g. a wallpaper rotator) removed it,
        // fall back to the private copy and keep that copy alive as the new wallpaper file:
        // deleting a file that the desktop currently points to would leave it blank later.
        let original = PathBuf::from(&backup.path);
        let target = if original.is_file() {
            original
        } else if let Some(copy) = backup
            .copy_path
            .as_deref()
            .map(PathBuf::from)
            .filter(|path| path.is_file())
        {
            // Imported records are data, never authority to rename or delete a path.
            let data = SEELEN_COMMON.app_data_dir().join("data");
            if copy.parent() != Some(data.as_path())
                || copy
                    .file_stem()
                    .is_none_or(|s| s != "aevora-wallpaper-original")
                || !copy.canonicalize()?.starts_with(data.canonicalize()?)
            {
                return Err("Wallpaper backup outside the active profile".into());
            }
            // The next backup can overwrite the original copy. Keep a separate stable file.
            let ext = copy.extension().and_then(|s| s.to_str()).unwrap_or("");
            if !matches!(ext, "jpg" | "jpeg" | "png" | "bmp" | "gif" | "webp") {
                return Err("Unsupported wallpaper backup".into());
            }
            let stable = data.join(format!(
                "aevora-wallpaper-restored-{}.{ext}",
                uuid::Uuid::new_v4()
            ));
            fs::copy(copy, &stable)?;
            stable
        } else {
            return Err("Original wallpaper unavailable. Backup record retained.".into());
        };
        let target_str = target.to_string_lossy().to_string();
        Com::run_with_context(|| -> Result<()> {
            let api: IDesktopWallpaper = Com::create_instance(&DesktopWallpaper)?;
            unsafe {
                if api.GetMonitorDevicePathCount()? > 1 {
                    return Err("Select a display before restoring wallpaper".into());
                }
                api.SetPosition(DESKTOP_WALLPAPER_POSITION(backup.position))?;
                let wide_path = WindowsString::from_str(&target_str);
                api.SetWallpaper(PCWSTR::null(), wide_path.as_pcwstr())?;
            }
            Ok(())
        })?;
        // The backup is only dropped once Windows accepted the restore.
        let _ = fs::remove_file(backup_file());
        Ok(())
    }
}
