//! All the work runs on a single worker thread: it owns the native layer and the saved state,
//! so requests are serialized without locks.

use crate::state_backup as backup;
mod stop_gate;
#[cfg(windows)]
mod windows;

use std::{
    path::{Path, PathBuf},
    sync::{Arc, LazyLock},
};

use crossbeam_channel::{Sender, bounded, unbounded};

use crate::{error::Result, platform};

use stop_gate::StopGate;

use super::domain::{
    NativeWallpaperSystem, OriginalWallpaper, SavedState, black_bmp, is_seelen_owned, paths_eq,
};
use super::ownership::merge_original_paths;

#[cfg(windows)]
type Platform = windows::WindowsNativeWallpaper;

const STATE_FILENAME: &str = "state.json";
const BLACK_FILENAME: &str = "black.bmp";

pub struct NativeWallpaperManager {
    worker: Sender<Request>,
    stop_gate: Arc<StopGate>,
}

impl NativeWallpaperManager {
    pub fn instance() -> &'static Self {
        static MANAGER: LazyLock<NativeWallpaperManager> =
            LazyLock::new(NativeWallpaperManager::create);
        &MANAGER
    }

    fn create() -> Self {
        let stop_gate = Arc::new(StopGate::default());
        Self {
            worker: spawn_worker(stop_gate.clone()),
            stop_gate,
        }
    }

    /// Sets the native wallpaper, `None` means black. Blocks until applied.
    pub fn set(&self, path: Option<PathBuf>) -> Result<()> {
        if !self.stop_gate.permits_set() {
            return Err("Native wallpaper service is shutting down".into());
        }
        self.request(Job::Set(path))
    }

    /// Restores the user's original wallpaper, no-op if it was never changed. Blocks until restored.
    pub fn restore(&self) -> Result<()> {
        self.request(Job::Restore)
    }

    pub fn has_persisted_recovery() -> Result<bool> {
        Ok(platform::local_data_dir()?
            .join("native-wallpaper")
            .join(STATE_FILENAME)
            .try_exists()?)
    }

    /// Last-chance service cleanup. Refuse any queued/new mirror requests and
    /// retry restoration once if a transient monitor or COM operation failed.
    pub fn stop_and_restore(&self) -> Result<()> {
        self.stop_gate.stop();
        if let Err(error) = self.restore() {
            log::warn!("Native wallpaper restore failed during shutdown; retrying: {error:?}");
            std::thread::sleep(std::time::Duration::from_millis(150));
            self.restore()?;
        }
        Ok(())
    }

    fn request(&self, job: Job) -> Result<()> {
        let (tx, rx) = bounded(1);
        self.worker
            .send((job, tx))
            .map_err(|_| "Native wallpaper worker is not running")?;
        rx.recv()?
    }
}

enum Job {
    Set(Option<PathBuf>),
    Restore,
}

type Request = (Job, Sender<Result<()>>);

struct Worker {
    platform: Platform,
    folder: Option<PathBuf>,
    /// `Some` while the native wallpaper is managed by us.
    state: Option<SavedState>,
    backup_error: Option<String>,
}

impl Worker {
    fn load(platform: Platform) -> Self {
        let folder = platform::local_data_dir()
            .map(|dir| dir.join("native-wallpaper"))
            .inspect_err(|err| log::error!("Native wallpaper folder unavailable: {err:?}"))
            .ok();
        let (state, backup_error) = match folder.as_ref() {
            Some(folder) => match backup::load(&folder.join(STATE_FILENAME)) {
                Ok(state) => (state, None),
                Err(error) => {
                    log::error!("Cannot read the original native wallpaper backup: {error:?}");
                    (None, Some(error.to_string()))
                }
            },
            None => (None, Some("Native wallpaper folder unavailable".into())),
        };
        Self {
            platform,
            folder,
            state,
            backup_error,
        }
    }

    fn ensure_backup_readable(&self) -> Result<()> {
        if let Some(error) = &self.backup_error {
            return Err(format!(
                "Original native wallpaper backup is unavailable; refusing to overwrite it: {error}"
            )
            .into());
        }
        Ok(())
    }

    fn folder(&self) -> Result<&Path> {
        Ok(self
            .folder
            .as_deref()
            .ok_or("Native wallpaper folder unavailable")?)
    }

    fn set(&mut self, path: Option<PathBuf>) -> Result<()> {
        self.ensure_backup_readable()?;
        let target = match path {
            Some(path) if path.is_file() => path,
            Some(_) => return Err("Requested native wallpaper file does not exist".into()),
            None => self.black_wallpaper()?,
        };
        let target_str = target.to_string_lossy().to_string();

        let current = self.platform.wallpapers()?;
        if current.is_empty() {
            return Err("No native wallpaper monitor could be read; refusing to replace it".into());
        }

        let mut state = match self.state.clone() {
            None => SavedState {
                original: self.platform.snapshot(current.clone())?,
                applied: None,
            },
            Some(mut state) => {
                self.refresh_original(&mut state, &current)?;
                state
            }
        };
        let already_applied = state.is_applied(&target_str)
            && current
                .iter()
                .all(|(_, wallpaper)| paths_eq(wallpaper, &target_str));
        if already_applied {
            return Ok(());
        }

        // persisted before touching the wallpaper, so a crash never loses the original one
        state.applied = Some(target_str.clone());
        backup::save(&self.folder()?.join(STATE_FILENAME), &state)?;
        self.state = Some(state);

        log::debug!("Setting native wallpaper: {target_str}");
        self.platform.set_filled_wallpaper(&target_str)
    }

    fn restore(&mut self) -> Result<()> {
        self.ensure_backup_readable()?;
        let Some(mut state) = self.state.clone() else {
            return Ok(());
        };
        let current = self.platform.wallpapers()?;
        if current.is_empty() && !state.original.by_monitor.is_empty() {
            return Err("No native wallpaper monitor was available for restoration".into());
        }
        if self.refresh_original(&mut state, &current)? {
            backup::save(&self.folder()?.join(STATE_FILENAME), &state)?;
            self.state = Some(state.clone());
        }

        log::info!("Restoring the user's native wallpaper");
        self.apply_original(&state.original)?;
        // Do not drop the only recovery state on a partial restore or failed
        // deletion. The next restore can retry the same original settings.
        backup::remove(&self.folder()?.join(STATE_FILENAME))?;
        self.state = None;
        Ok(())
    }

    /// Preserve externally selected wallpapers without replacing the
    /// originals on monitors still showing Aevora's image or disconnected.
    fn refresh_original(
        &self,
        state: &mut SavedState,
        current: &[(String, String)],
    ) -> Result<bool> {
        let Some(paths) = merge_original_paths(&state.original.by_monitor, current, |wallpaper| {
            state.is_applied(wallpaper) || is_seelen_owned(wallpaper)
        }) else {
            return Ok(false);
        };
        log::info!("Native wallpaper was changed externally, preserving the user's changes");
        state.original = self.platform.snapshot(paths)?;
        Ok(true)
    }

    fn apply_original(&self, original: &OriginalWallpaper) -> Result<()> {
        self.platform.set_style(original)?;

        if let Some(slideshow) = &original.slideshow {
            match self.platform.set_slideshow(slideshow) {
                Ok(()) => return Ok(()),
                // e.g. its folder was deleted, the static wallpapers are restored instead
                Err(err) => log::error!("Failed to restore the slideshow: {err:?}"),
            }
        }

        let fallback = original
            .by_monitor
            .first()
            .map(|(_, wallpaper)| wallpaper.as_str())
            .unwrap_or_default();
        let same_for_all = original
            .by_monitor
            .iter()
            .all(|(_, wallpaper)| paths_eq(wallpaper, fallback));

        if same_for_all {
            return self.platform.set_wallpaper(None, fallback);
        }

        let monitors = self.platform.wallpapers()?;
        if monitors.is_empty() && !original.by_monitor.is_empty() {
            return Err("No native wallpaper monitor was available for restoration".into());
        }
        backup::restore_each(monitors, |(monitor, _)| {
            let wallpaper = original
                .by_monitor
                .iter()
                .find(|(saved, _)| saved.eq_ignore_ascii_case(&monitor))
                .map(|(_, wallpaper)| wallpaper.as_str())
                .unwrap_or(fallback);
            self.platform
                .set_wallpaper(Some(&monitor), wallpaper)
                .inspect_err(|error| {
                    log::error!("Failed to restore the wallpaper of monitor {monitor}: {error:?}");
                })
        })
    }

    /// Solid black image, stretched by the `Fill` position.
    fn black_wallpaper(&self) -> Result<PathBuf> {
        let folder = self.folder()?;
        let path = folder.join(BLACK_FILENAME);
        if !path.is_file() {
            std::fs::create_dir_all(folder)?;
            std::fs::write(&path, black_bmp())?;
        }
        Ok(path)
    }
}

fn spawn_worker(stop_gate: Arc<StopGate>) -> Sender<Request> {
    let (tx, rx) = unbounded::<Request>();
    let spawned = std::thread::Builder::new()
        .name("Native Wallpaper".to_string())
        .spawn(move || {
            let mut platform = Platform::create();
            if let Err(err) = platform.init() {
                log::error!("Native wallpaper worker could not be initialized: {err:?}");
            }
            let mut worker = Worker::load(platform);
            for (job, response) in rx {
                let result = match job {
                    Job::Set(path) if stop_gate.permits_set() => worker.set(path),
                    Job::Set(_) => Err("Native wallpaper service is shutting down".into()),
                    Job::Restore => worker.restore(),
                };
                let _ = response.send(result);
            }
        });
    if let Err(err) = spawned {
        log::error!("Failed to spawn the native wallpaper worker: {err:?}");
    }
    tx
}
