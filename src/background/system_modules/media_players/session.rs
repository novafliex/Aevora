//! Per-session identity tracking and command target validation.
//!
//! Windows GSMTC addresses sessions by app id (AUMID); two sessions of the same app can
//! exist at once and a session closure/reopen reuses the app id. Every media action is
//! bound to an app id **plus** an instance key fixed when the session object is loaded,
//! so stale controls, menus and async requests can never operate on a different (or newer)
//! session.

use seelen_core::system_state::MediaPlayer;

/// Normalized capability snapshot from the OS-reported controls and playback metadata.
/// Unknown sources (unknown kind, no timeline) degrade to "not offered".
pub fn detect_capabilities(
    kind: seelen_core::system_state::MediaPlayerKind,
    controls: &seelen_core::system_state::MediaPlayerAvailableControls,
    title: &str,
    author: &str,
    duration_ns: i64,
    is_qq_music: bool,
) -> seelen_core::system_state::MediaPlayerCapabilities {
    use seelen_core::system_state::{
        MediaPlayerCapabilities, MediaPlayerKind, MediaPlayerLyricsCapability,
    };
    let has_track = !title.trim().is_empty() && !author.trim().is_empty();
    let has_timeline = duration_ns > 0;
    let toggle_play_pause = controls.toggle_play_pause || (controls.play && controls.pause);
    let seek = controls.seek && has_timeline && kind != MediaPlayerKind::Image;
    let can_lyrics = is_qq_music && kind == MediaPlayerKind::Music && has_track && has_timeline;
    MediaPlayerCapabilities {
        play: controls.play || controls.toggle_play_pause,
        pause: controls.pause || controls.toggle_play_pause,
        toggle_play_pause,
        previous: controls.previous,
        next: controls.next,
        seek,
        lyrics: if can_lyrics {
            MediaPlayerLyricsCapability::QqLocalCache
        } else {
            MediaPlayerLyricsCapability::None
        },
    }
}

/// Builds an instance key for a loaded session. `token` is a platform value unique per
/// loaded session object; the track fingerprint captured at load time helps distinguish a
/// replacement that reuses the same address. The key is computed once per load and kept
/// stable across track changes.
pub fn instance_key(
    app_id: &str,
    token: u64,
    title: &str,
    author: &str,
    duration_ns: i64,
) -> String {
    let fingerprint = track_fingerprint(title, author, duration_ns);
    format!("{app_id}#{token:x}:{fingerprint:x}")
}

/// FNV-1a 64-bit hash used for compact, deterministic instance fingerprints.
pub fn track_fingerprint(title: &str, author: &str, duration_ns: i64) -> u64 {
    let mut hash: u64 = 0xcbf2_9ce4_8422_2325;
    for part in [title, "\u{1f}", author, "\u{1f}"] {
        for byte in part.bytes() {
            hash ^= u64::from(byte);
            hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
        }
    }
    for byte in duration_ns.to_le_bytes() {
        hash ^= u64::from(byte);
        hash = hash.wrapping_mul(0x0000_0100_0000_01b3);
    }
    hash
}

/// Outcome of resolving a requested command target against the loaded sessions.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TargetResolution {
    /// The exact session instance the caller addressed is still loaded.
    Current,
    /// The app id is loaded, but as a different/newer session instance.
    Replaced,
    /// The app id is not loaded at all.
    Gone,
}

/// Validates that `instance` (when supplied) matches the loaded player's instance key.
/// Callers without an instance key (legacy callers) are only accepted while the app id
/// is loaded; they never fall back to another app.
pub fn resolve_target(player: Option<&MediaPlayer>, instance: Option<&str>) -> TargetResolution {
    let Some(player) = player else {
        return TargetResolution::Gone;
    };
    match (instance, player.instance_id.as_deref()) {
        (Some(expected), Some(current)) if expected == current => TargetResolution::Current,
        (Some(_), _) => TargetResolution::Replaced,
        // Legacy caller without an instance key: accept the currently loaded instance.
        (None, _) => TargetResolution::Current,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use seelen_core::system_state::{
        MediaPlayer, MediaPlayerAvailableControls, MediaPlayerCapabilities, MediaPlayerKind,
        MediaPlayerLyricsCapability, MediaPlayerOwner, MediaPlayerTimeline,
    };

    fn player(umid: &str, instance: Option<&str>, title: &str) -> MediaPlayer {
        MediaPlayer {
            umid: umid.into(),
            title: title.into(),
            author: "artist".into(),
            thumbnail: None,
            owner: MediaPlayerOwner { name: umid.into() },
            timeline: MediaPlayerTimeline {
                start: 0,
                end: 240_000_000_000,
                position: 0,
                min_seek: 0,
                max_seek: 0,
                last_updated_time: 0,
            },
            playing: false,
            default: false,
            available_controls: MediaPlayerAvailableControls::default(),
            instance_id: instance.map(str::to_owned),
            kind: MediaPlayerKind::Music,
            capabilities: MediaPlayerCapabilities {
                lyrics: MediaPlayerLyricsCapability::None,
                ..Default::default()
            },
        }
    }

    #[test]
    fn matching_instance_is_accepted_and_replacement_is_rejected() {
        let current = player("QQMusic.exe", Some("QQMusic.exe#1:aa"), "song");
        assert_eq!(
            resolve_target(Some(&current), Some("QQMusic.exe#1:aa")),
            TargetResolution::Current
        );
        assert_eq!(
            resolve_target(Some(&current), Some("QQMusic.exe#2:bb")),
            TargetResolution::Replaced
        );
    }

    #[test]
    fn missing_app_is_gone_and_never_falls_back_to_another_app() {
        let other = player("chrome.exe", Some("chrome.exe#1:cc"), "video");
        assert_eq!(
            resolve_target(Some(&other), Some("QQMusic.exe#1:aa")),
            TargetResolution::Replaced
        );
        assert_eq!(
            resolve_target(None, Some("QQMusic.exe#1:aa")),
            TargetResolution::Gone
        );
    }

    #[test]
    fn legacy_caller_without_instance_targets_the_current_instance_only() {
        let current = player("QQMusic.exe", Some("QQMusic.exe#1:aa"), "song");
        assert_eq!(
            resolve_target(Some(&current), None),
            TargetResolution::Current
        );
        assert_eq!(resolve_target(None, None), TargetResolution::Gone);
    }

    #[test]
    fn instance_key_changes_on_track_change_but_is_stable_for_same_track() {
        let a = instance_key("chrome.exe", 0x1234, "video A", "channel", 180_000_000_000);
        let a_again = instance_key("chrome.exe", 0x1234, "video A", "channel", 180_000_000_000);
        let b = instance_key("chrome.exe", 0x1234, "video B", "channel", 180_000_000_000);
        let other_session =
            instance_key("chrome.exe", 0x9999, "video A", "channel", 180_000_000_000);
        assert_eq!(a, a_again);
        assert_ne!(a, b);
        assert_ne!(a, other_session);
    }
}
