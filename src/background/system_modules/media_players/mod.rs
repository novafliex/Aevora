mod application;
mod domain;
mod local_lyrics;
mod qq_desktop;
mod qrc;
mod session;

use std::sync::Once;

use seelen_core::{handlers::SeelenEvent, system_state::MediaPlayer};

use crate::{app::emit_to_webviews, error::Result};

use self::{application::MediaPlayersManager, domain::MediaPlayersEvent};

/// Manager instance, bridging its events to the webviews on first access.
fn get_manager() -> &'static MediaPlayersManager {
    static REGISTER: Once = Once::new();
    REGISTER.call_once(|| {
        MediaPlayersManager::subscribe(|event| match event {
            MediaPlayersEvent::Changed => {
                emit_to_webviews(
                    SeelenEvent::MediaSessions,
                    MediaPlayersManager::instance().players(),
                );
            }
        });
    });
    MediaPlayersManager::instance()
}

impl crate::tauri_handlers::Handlers {
    pub fn get_media_sessions() -> Vec<MediaPlayer> {
        get_manager().players()
    }

    pub async fn get_local_qq_lyrics(
        id: String,
        title: String,
        artist: String,
        duration: u64,
        instance_id: Option<String>,
    ) -> Result<Option<String>> {
        if !get_manager().players().iter().any(|p| {
            matches_instance(
                &p.umid,
                p.instance_id.as_deref(),
                &id,
                instance_id.as_deref(),
            ) && p.title == title
                && p.author == artist
        }) {
            return Ok(None);
        }
        tokio::task::spawn_blocking(move || {
            local_lyrics::read_qq_cache(&id, &title, &artist, duration)
        })
        .await
        .map_err(|err| err.to_string())?
    }

    pub async fn show_qq_desktop_lyrics(id: String, instance_id: Option<String>) -> Result<bool> {
        if !qq_desktop::is_qq_music(&id)
            || !get_manager().players().iter().any(|p| {
                matches_instance(
                    &p.umid,
                    p.instance_id.as_deref(),
                    &id,
                    instance_id.as_deref(),
                )
            })
        {
            return Ok(false);
        }
        tokio::task::spawn_blocking(qq_desktop::show_lyrics)
            .await
            .map_err(|err| err.to_string())?
    }

    pub fn media_next(id: String, instance_id: Option<String>) -> Result<()> {
        get_manager().skip_next(&id, instance_id.as_deref())
    }

    pub fn media_prev(id: String, instance_id: Option<String>) -> Result<()> {
        get_manager().skip_previous(&id, instance_id.as_deref())
    }

    pub fn media_toggle_play_pause(id: String, instance_id: Option<String>) -> Result<()> {
        get_manager().toggle_play_pause(&id, instance_id.as_deref())
    }

    /// `position` is the target playback position in nanoseconds, matching the units
    /// used by `MediaPlayerTimeline` (start/end/position/min_seek/max_seek).
    pub fn media_seek(id: String, position: i64, instance_id: Option<String>) -> Result<()> {
        get_manager().seek(&id, position, instance_id.as_deref())
    }
}

/// A legacy caller without an instance key only targets the currently loaded instance of
/// that app id; a caller with an instance key requires the exact loaded instance.
fn matches_instance(
    current_umid: &str,
    current_instance: Option<&str>,
    requested_umid: &str,
    requested_instance: Option<&str>,
) -> bool {
    if current_umid != requested_umid {
        return false;
    }
    match (requested_instance, current_instance) {
        (Some(expected), Some(current)) => expected == current,
        (Some(_), None) => false,
        (None, _) => true,
    }
}
