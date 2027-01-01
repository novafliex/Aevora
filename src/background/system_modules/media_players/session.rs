use seelen_core::system_state::{
    MediaPlayer, MediaPlayerCapabilities, MediaPlayerKind, MediaPlayerLyricsCapability,
};

pub fn refresh_capabilities(player: &mut MediaPlayer) {
    let controls = &player.available_controls;
    let timeline = &player.timeline;
    let timed = timeline.end > timeline.start.max(0);
    let app = player
        .umid
        .rsplit(['\\', '/'])
        .next()
        .unwrap_or_default()
        .to_ascii_lowercase();
    let qq = matches!(app.as_str(), "qqmusic.exe" | "qqmusic" | "tencent.qqmusic");
    let lyrics = qq
        && player.kind == MediaPlayerKind::Music
        && timed
        && !player.title.trim().is_empty()
        && !player.author.trim().is_empty();
    player.capabilities = MediaPlayerCapabilities {
        play: controls.play || controls.toggle_play_pause,
        pause: controls.pause || controls.toggle_play_pause,
        toggle_play_pause: controls.toggle_play_pause
            || if player.playing {
                controls.pause
            } else {
                controls.play
            },
        previous: controls.previous,
        next: controls.next,
        seek: controls.seek && timed && player.kind != MediaPlayerKind::Image,
        lyrics: if lyrics {
            MediaPlayerLyricsCapability::QqLocalCache
        } else {
            MediaPlayerLyricsCapability::None
        },
    };
}

/// Old callers without an instance can only address an unambiguous app. Never
/// retry an explicit miss using the app ID or the system's current player.
pub fn resolve_target<'a>(
    players: impl Iterator<Item = &'a MediaPlayer>,
    app: &str,
    instance: Option<&str>,
) -> Option<&'a MediaPlayer> {
    let mut matching = players.filter(|p| {
        p.umid == app
            && p.instance_id.is_some()
            && instance.is_none_or(|id| p.instance_id.as_deref() == Some(id))
    });
    let first = matching.next()?;
    matching.next().is_none().then_some(first)
}

#[cfg(test)]
mod tests {
    use super::*;
    use seelen_core::system_state::MediaPlayerOwner;

    fn player(id: &str) -> MediaPlayer {
        MediaPlayer {
            umid: "chrome.exe".into(),
            instance_id: Some(id.into()),
            title: "same".into(),
            author: "artist".into(),
            thumbnail: None,
            owner: MediaPlayerOwner {
                name: "Chrome".into(),
            },
            timeline: Default::default(),
            playing: false,
            default: false,
            kind: MediaPlayerKind::Music,
            available_controls: Default::default(),
            capabilities: Default::default(),
        }
    }

    #[test]
    fn duplicate_app_ids_require_the_exact_instance() {
        let players = [player("a"), player("b")];
        assert_eq!(
            resolve_target(players.iter(), "chrome.exe", Some("b")),
            Some(&players[1])
        );
        assert_eq!(resolve_target(players.iter(), "chrome.exe", None), None);
        assert_eq!(
            resolve_target(players.iter(), "QQMusic.exe", Some("b")),
            None
        );
    }

    #[test]
    fn reopening_the_same_track_invalidates_the_previous_controls() {
        let now = [player("new")];
        assert_eq!(resolve_target(now.iter(), "chrome.exe", Some("old")), None);
        assert_eq!(
            resolve_target(now.iter(), "chrome.exe", None),
            Some(&now[0])
        );
        assert_eq!(resolve_target(std::iter::empty(), "chrome.exe", None), None);
    }

    #[test]
    fn only_the_current_direction_needs_to_be_supported() {
        let mut p = player("a");
        p.available_controls.play = true;
        p.available_controls.seek = true;
        refresh_capabilities(&mut p);
        assert!(p.capabilities.toggle_play_pause && !p.capabilities.seek);
        p.playing = true;
        refresh_capabilities(&mut p);
        assert!(!p.capabilities.toggle_play_pause);
        p.available_controls.pause = true;
        p.available_controls.play = false;
        p.timeline.end = 100;
        refresh_capabilities(&mut p);
        assert!(p.capabilities.toggle_play_pause && p.capabilities.seek);
        assert_eq!(p.capabilities.lyrics, MediaPlayerLyricsCapability::None);
        p.umid = "QQMusic.exe".into();
        refresh_capabilities(&mut p);
        assert_eq!(
            p.capabilities.lyrics,
            MediaPlayerLyricsCapability::QqLocalCache
        );
        p.kind = MediaPlayerKind::Video;
        refresh_capabilities(&mut p);
        assert_eq!(p.capabilities.lyrics, MediaPlayerLyricsCapability::None);
    }
}
