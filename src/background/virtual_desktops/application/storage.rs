use std::sync::{
    LazyLock,
    atomic::{AtomicU32, Ordering},
};

use crate::{
    error::{Result, ResultLogExt},
    utils::{
        constants::SEELEN_COMMON,
        lock_free::{SyncHashMap, SyncVec},
    },
    virtual_desktops::domain::get_indexes,
};
use seelen_core::state::VirtualDesktops;
use slu_utils::{Debounce, debounce};

use super::VdManager;

impl From<VirtualDesktops> for VdManager {
    fn from(value: VirtualDesktops) -> Self {
        let (workspace_index, window_index) = get_indexes(&value.monitors);
        Self {
            monitors: SyncHashMap::from(value.monitors),
            pinned: SyncVec::from(value.pinned),
            switching: AtomicU32::new(0),
            workspace_index: SyncHashMap::from(workspace_index),
            window_index: SyncHashMap::from(window_index),
        }
    }
}

impl From<&VdManager> for VirtualDesktops {
    fn from(value: &VdManager) -> Self {
        Self {
            monitors: value.monitors.to_hash_map(),
            pinned: value.pinned.to_vec(),
            switching: value.switching.load(Ordering::SeqCst) > 0,
        }
    }
}

pub fn load_stored() -> Result<VirtualDesktops> {
    let path = SEELEN_COMMON.app_cache_dir().join("workspaces2.json");
    let file = std::fs::File::open(path)?;
    file.lock()?;
    Ok(serde_json::from_reader(file)?)
}

fn save_state() -> Result<()> {
    let path = SEELEN_COMMON.app_cache_dir().join("workspaces2.json");
    let state: VirtualDesktops = VdManager::instance().into();

    let data = serde_json::to_vec(&state)?;
    if std::fs::read(&path).is_ok_and(|previous| previous == data) {
        return Ok(());
    }
    crate::utils::atomic_write_file(&path, &data)?;

    log::trace!("desktop workspaces successfully saved");
    Ok(())
}

static SAVE_GATE: crate::utils::save_gate::SaveGate = crate::utils::save_gate::SaveGate::new();

/// Flush the last requested layout on orderly exit without initializing a
/// manager that never requested a save.
pub(super) fn flush_save() -> Result<()> {
    SAVE_GATE.flush_if_requested(save_state)
}

pub fn request_save() {
    SAVE_GATE.request();
    static SAVE_DEBOUNCER: LazyLock<Debounce<()>> = LazyLock::new(|| {
        debounce(
            |_| {
                SAVE_GATE.write(save_state).log_error();
            },
            std::time::Duration::from_secs(2),
        )
    });
    SAVE_DEBOUNCER.call(());
}
