use std::{path::PathBuf, sync::Arc, time::Duration};

use crate::system_modules::user_folders::domain::{is_ignored_entry, max_scan_depth};
use notify_debouncer_full::notify::{self, ReadDirectoryChangesWatcher, RecursiveMode, Watcher};
use seelen_core::system_state::FolderType;
use tauri::Manager;

use crate::{
    app::get_app_handle,
    error::Result,
    system_modules::user_folders::domain::{UserFoldersEvent, UserFoldersSystem},
};

const WATCHER_DEBOUNCE: Duration = Duration::from_secs(1);

pub struct WindowsUserFolders {
    /// One per watched folder, dropping them stops the watching.
    watchers: Vec<ReadDirectoryChangesWatcher>,
}

impl UserFoldersSystem for WindowsUserFolders {
    fn create() -> Self {
        Self {
            watchers: Vec::new(),
        }
    }

    fn init<F>(&mut self, folders: &[(FolderType, PathBuf)], on_event: F) -> Result<()>
    where
        F: Fn(UserFoldersEvent) + Send + Sync + 'static,
    {
        let on_event = Arc::new(on_event);
        for (folder, path) in folders {
            match watch_folder(*folder, path, on_event.clone()) {
                Ok(watcher) => self.watchers.push(watcher),
                Err(err) => {
                    log::error!("Failed to watch user folder {folder:?} ({path:?}): {err:?}")
                }
            }
        }
        Ok(())
    }

    fn folder_path(&self, folder: FolderType) -> Option<PathBuf> {
        let resolver = get_app_handle().path();
        match folder {
            FolderType::Recent => {
                Some(resolver.data_dir().ok()?.join("Microsoft\\Windows\\Recent"))
            }
            FolderType::Desktop => resolver.desktop_dir().ok(),
            FolderType::Downloads => resolver.download_dir().ok(),
            FolderType::Documents => resolver.document_dir().ok(),
            FolderType::Pictures => resolver.picture_dir().ok(),
            FolderType::Videos => resolver.video_dir().ok(),
            FolderType::Music => resolver.audio_dir().ok(),
        }
    }
}

fn watch_folder<F>(
    folder: FolderType,
    path: &std::path::Path,
    on_event: Arc<F>,
) -> Result<ReadDirectoryChangesWatcher>
where
    F: Fn(UserFoldersEvent) + Send + Sync + 'static,
{
    // We only need an invalidation signal. Maintaining a recursive file-id
    // map indexes entire build trees before the scanner can prune them.
    let root = path.to_path_buf();
    let invalidate = slu_utils::debounce(
        move |()| on_event(UserFoldersEvent::FolderChanged { folder }),
        WATCHER_DEBOUNCE,
    );
    let mut watcher =
        notify::recommended_watcher(move |result: notify::Result<notify::Event>| match result {
            Ok(event) => {
                if event.need_rescan()
                    || event.paths.is_empty()
                    || event.paths.iter().any(|p| {
                        let Ok(relative) = p.strip_prefix(&root) else {
                            return true;
                        };
                        relative.components().count() <= max_scan_depth(folder)
                            && !relative.ancestors().any(is_ignored_entry)
                    })
                {
                    invalidate.call(());
                }
            }
            Err(err) => log::error!("Folder Watcher Error for {folder:?}: {err:?}"),
        })?;
    watcher.watch(
        path,
        if max_scan_depth(folder) == 1 {
            RecursiveMode::NonRecursive
        } else {
            RecursiveMode::Recursive
        },
    )?;
    Ok(watcher)
}
