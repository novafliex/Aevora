use std::sync::atomic::{AtomicBool, Ordering};

use seelen_core::{
    handlers::SeelenEvent,
    state::shortcuts::{ResolvedShortcut, resolve_shortcuts, system_shortcut_declarations},
};
use slu_ipc::messages::SvcAction;

use crate::{
    app::emit_to_webviews, cli::ServicePipe, error::Result, resources::RESOURCES, state::FULL_STATE,
};

pub static SHORTCUTS_PAUSED: AtomicBool = AtomicBool::new(false);

pub fn toggle_pause() -> Result<()> {
    let was_paused = SHORTCUTS_PAUSED.fetch_xor(true, Ordering::SeqCst);
    let now_paused = !was_paused;
    if now_paused {
        send_pause_only()?;
    } else {
        sync_for_desktop()?;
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
    if paused || !active {
        return ServicePipe::request(SvcAction::SetShortcuts(Vec::new()));
    }
    send_all()
}

fn send_all() -> Result<()> {
    let state = FULL_STATE.load();
    let widgets = RESOURCES.widgets();
    let widget_refs: Vec<_> = widgets.iter().map(|w| w.as_ref()).collect();
    let (resolved, _) = resolve_shortcuts(&state.settings, &widget_refs);
    ServicePipe::request(SvcAction::SetShortcuts(resolved))
}

fn send_pause_only() -> Result<()> {
    let state = FULL_STATE.load();
    let decls = system_shortcut_declarations();
    let shortcuts = decls
        .iter()
        .find(|d| d.id == "shortcuts-pause-toggle")
        .and_then(|d| {
            let keys = state
                .settings
                .shortcuts
                .shortcuts
                .get("shortcuts-pause-toggle")
                .cloned()
                .unwrap_or_else(|| d.default_keys.clone());
            if keys.is_empty() {
                None
            } else {
                Some(ResolvedShortcut {
                    command: d.command.clone(),
                    keys,
                })
            }
        })
        .into_iter()
        .collect();
    ServicePipe::request(SvcAction::SetShortcuts(shortcuts))
}
