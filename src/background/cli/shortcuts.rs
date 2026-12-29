use std::sync::atomic::{AtomicBool, Ordering};

use seelen_core::{handlers::SeelenEvent, state::shortcuts::resolve_shortcuts};
use slu_ipc::messages::SvcAction;

use crate::{
    app::emit_to_webviews, cli::ServicePipe, error::Result, resources::RESOURCES, state::FULL_STATE,
};

pub static SHORTCUTS_PAUSED: AtomicBool = AtomicBool::new(false);

pub fn toggle_pause() -> Result<()> {
    let was_paused = SHORTCUTS_PAUSED.fetch_xor(true, Ordering::SeqCst);
    let now_paused = !was_paused;
    if let Err(error) = sync_for_desktop() {
        let _ = SHORTCUTS_PAUSED.compare_exchange(
            now_paused,
            was_paused,
            Ordering::SeqCst,
            Ordering::SeqCst,
        );
        return Err(error);
    }
    emit_to_webviews(SeelenEvent::ShortcutsPaused, now_paused);
    Ok(())
}

/// Registers the configured shortcuts only while the Aevora desktop is active.
/// In tray-resident / native Windows desktop mode no Aevora hotkey is registered,
/// so Windows and application shortcuts keep working untouched.
pub fn sync_for_desktop() -> Result<()> {
    let paused = SHORTCUTS_PAUSED.load(Ordering::SeqCst);
    let active = crate::aevora_tray::is_aevora_desktop_active();
    if !active {
        return ServicePipe::request(SvcAction::SetShortcuts(Vec::new()));
    }
    let state = FULL_STATE.load();
    let widgets = RESOURCES.widgets();
    let refs: Vec<_> = widgets.iter().map(|w| w.as_ref()).collect();
    let (mut resolved, _) = resolve_shortcuts(&state.settings, &refs);
    if paused {
        resolved.retain(|s| s.command.len() == 1 && s.command[0] == "toggle-shortcuts-pause");
    }
    ServicePipe::request(SvcAction::SetShortcuts(resolved))
}
