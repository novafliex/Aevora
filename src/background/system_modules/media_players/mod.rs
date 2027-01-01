mod application;
mod domain;
mod local_lyrics;
mod qq_desktop;
mod qrc;
mod session;

use std::sync::Once;

use seelen_core::{
    handlers::SeelenEvent,
    system_state::{MediaPlayer, MediaPlayerLyricsCapability},
};

use crate::{
    app::emit_to_webviews,
    error::{Result, ResultLogExt},
};

use self::application::MediaPlayersManager;

/// Manager instance, bridging its events to the webviews on first access.
fn get_manager() -> &'static MediaPlayersManager {
    static REGISTER: Once = Once::new();
    REGISTER.call_once(|| {
        MediaPlayersManager::subscribe(|event| {
            if let Some(players) = MediaPlayersManager::instance()
                .process(event)
                .ok_logged()
                .flatten()
            {
                emit_to_webviews(SeelenEvent::MediaSessions, players);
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
        let Ok(player) = get_manager().resolve(&id, instance_id.as_deref()) else {
            return Ok(None);
        };
        if player.capabilities.lyrics != MediaPlayerLyricsCapability::QqLocalCache
            || player.title != title
            || player.author != artist
            || player.timeline.end.saturating_add(500_000_000) / 1_000_000_000 != duration as i64
        {
            return Ok(None);
        }
        tokio::task::spawn_blocking(move || {
            let text = local_lyrics::read_qq_cache(&id, &title, &artist, duration)?;
            Ok(text.filter(|_| still_current(&player)))
        })
        .await
        .map_err(|err| err.to_string())?
    }

    pub async fn show_qq_desktop_lyrics(id: String, instance_id: Option<String>) -> Result<bool> {
        let Ok(player) = get_manager().resolve(&id, instance_id.as_deref()) else {
            return Ok(false);
        };
        if !qq_desktop::is_qq_music(&id)
            || player.capabilities.lyrics != MediaPlayerLyricsCapability::QqLocalCache
        {
            return Ok(false);
        }
        tokio::task::spawn_blocking(move || {
            qq_desktop::show_lyrics(|| {
                still_current(&player)
                    && get_manager()
                        .players()
                        .iter()
                        .filter(|p| qq_desktop::is_qq_music(&p.umid))
                        .count()
                        == 1
            })
        })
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

fn still_current(player: &MediaPlayer) -> bool {
    let Some(key) = player.instance_id.as_deref() else {
        return false;
    };
    get_manager()
        .resolve(&player.umid, Some(key))
        .is_ok_and(|p| {
            p.title == player.title
                && p.author == player.author
                && p.timeline.end == player.timeline.end
                && p.capabilities.lyrics == player.capabilities.lyrics
                && get_manager().is_live(key)
        })
}
