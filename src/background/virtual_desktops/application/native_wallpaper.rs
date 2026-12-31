//! Mirrors the wallpaper of the primary monitor's active workspace on the native desktop wallpaper,
//! so system surfaces that show it (UAC prompt, session transitions, etc.) match Seelen UI.
//! The service applies it and restores the user's own wallpaper when the app closes.

use std::path::PathBuf;
use std::sync::LazyLock;

use seelen_core::resource::{SluResource, WidgetId};
use seelen_core::state::{Wallpaper, WallpaperKind};
use slu_ipc::{ServiceIpc, messages::SvcAction};

use crate::error::Result;
use crate::get_tokio_handle;
use crate::platform::monitor::Monitor;
use crate::resources::RESOURCES;
use crate::state::FULL_STATE;
use crate::utils::lock_free::TracedMutex;

use super::{VdManager, latest_native_wallpaper::LatestRequest};

/// Image formats the native wallpaper engine can display without extra codecs.
const NATIVE_IMAGE_EXTENSIONS: [&str; 9] = [
    "jpg", "jpeg", "jfif", "png", "bmp", "dib", "gif", "tif", "tiff",
];

/// One serialized worker per process; repeated requests are skipped only
/// after successful service acknowledgement.
static REQUESTS: LazyLock<TracedMutex<LatestRequest<NativeWallpaperRequest>>> =
    LazyLock::new(|| TracedMutex::new(LatestRequest::default()));

#[derive(Debug, Clone, PartialEq, Eq)]
enum NativeWallpaperRequest {
    /// `None` = black.
    Set(Option<PathBuf>),
    Restore,
}

/// Recomputes the native wallpaper and sends it to the service if it changed.
pub fn sync() {
    let request = if is_wall_enabled_on_primary() {
        NativeWallpaperRequest::Set(primary_static_wallpaper())
    } else {
        NativeWallpaperRequest::Restore
    };

    if !REQUESTS.lock().submit(request) {
        return;
    }
    get_tokio_handle().spawn(async {
        loop {
            let next = { REQUESTS.lock().next() };
            let Some(request) = next else {
                return;
            };
            log::trace!("Native wallpaper: {request:?}");
            let action = match &request {
                NativeWallpaperRequest::Set(path) => {
                    SvcAction::SetNativeWallpaper { path: path.clone() }
                }
                NativeWallpaperRequest::Restore => SvcAction::RestoreNativeWallpaper,
            };
            let result = ServiceIpc::send(action).await;
            let succeeded = result.is_ok();
            if let Err(error) = result {
                log::error!("Native wallpaper service request failed: {error:?}");
            }
            if !REQUESTS.lock().finish(request, succeeded) {
                return;
            }
        }
    });
}

pub(crate) fn is_wall_enabled_on_primary() -> bool {
    let state = FULL_STATE.load();
    let wall = WidgetId::known_wall();
    match Monitor::primary().stable_id() {
        Ok(monitor_id) => state.is_widget_enable_on_monitor(&wall, &monitor_id),
        Err(_) => state.is_widget_enabled(&wall),
    }
}

/// Static image of the wallpaper shown on the primary monitor, `None` if there is none.
pub(crate) fn primary_static_wallpaper() -> Option<PathBuf> {
    static_wallpaper_for(Monitor::primary().stable_id().ok()?)
}

pub(crate) fn static_wallpaper_for(
    monitor_id: seelen_core::system_state::MonitorId,
) -> Option<PathBuf> {
    let wallpaper_id = VdManager::instance()
        .monitors
        .get(&monitor_id, |monitor| {
            monitor.active_workspace().wallpaper.clone()
        })??;
    let wallpaper = RESOURCES.wallpapers.get_sync(&wallpaper_id)?;
    static_image_of(&wallpaper)
        .inspect_err(|err| log::error!("Failed to resolve the native wallpaper: {err:?}"))
        .ok()
        .flatten()
}

/// The image itself for image wallpapers, the thumbnail for the others (videos, layered, etc.)
/// or when the image format is not supported natively.
fn static_image_of(wallpaper: &Wallpaper) -> Result<Option<PathBuf>> {
    let image = match wallpaper.r#type {
        WallpaperKind::Image => wallpaper.filename.as_ref(),
        _ => None,
    };
    let directory = wallpaper.metadata().directory()?;
    Ok(image
        .into_iter()
        .chain(wallpaper.thumbnail_filename.as_ref())
        .map(|filename| directory.join(filename))
        .find(|path| is_native_image(path) && path.is_file()))
}

fn is_native_image(path: &std::path::Path) -> bool {
    path.extension()
        .map(|ext| ext.to_string_lossy().to_lowercase())
        .is_some_and(|ext| NATIVE_IMAGE_EXTENSIONS.contains(&ext.as_str()))
}
