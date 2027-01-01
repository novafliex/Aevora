mod instances;
#[cfg(windows)]
mod windows;

use super::{
    domain::{MediaPlayersSysEvent, MediaPlayersSystem, seek_range},
    session::{refresh_capabilities, resolve_target},
};
use crate::{
    error::{Result, ResultLogExt},
    event_manager,
};
use parking_lot::Mutex;
use seelen_core::system_state::MediaPlayer;
use std::{sync::LazyLock, time::Duration};

#[cfg(windows)]
type Platform = windows::WindowsMediaPlayers;

struct PlayerEntry {
    player: MediaPlayer,
    revision: u64,
    retry_pending: bool,
}

impl PlayerEntry {
    fn id(&self) -> &str {
        self.player
            .instance_id
            .as_deref()
            .expect("native session key")
    }
}

pub struct MediaPlayersManager {
    platform: Platform,
    players: Mutex<Vec<PlayerEntry>>,
}

// Use the existing dispatcher to serialize OS notifications, including delayed
// retries. Never block a WinRT callback or hold the snapshot lock over OS calls.
event_manager!(MediaPlayersManager, MediaPlayersSysEvent);

impl MediaPlayersManager {
    pub fn instance() -> &'static Self {
        static MANAGER: LazyLock<MediaPlayersManager> = LazyLock::new(|| {
            let mut manager = MediaPlayersManager {
                platform: Platform::create(),
                players: Mutex::default(),
            };
            manager.init().log_error();
            manager
        });
        &MANAGER
    }

    fn init(&mut self) -> Result<()> {
        self.platform.init(Self::send)?;
        self.sync_players()
    }

    pub fn players(&self) -> Vec<MediaPlayer> {
        self.players
            .lock()
            .iter()
            .map(|entry| entry.player.clone())
            .collect()
    }

    pub fn process(&self, event: MediaPlayersSysEvent) -> Result<Option<Vec<MediaPlayer>>> {
        let before = self.players();
        match event {
            MediaPlayersSysEvent::PlayersChanged => self.sync_players()?,
            MediaPlayersSysEvent::RecommendedChanged => self.update_recommended_player(),
            MediaPlayersSysEvent::RetryThumbnail { id, revision } => {
                self.retry_thumbnail(&id, revision)
            }
            MediaPlayersSysEvent::PropertiesChanged { id } => {
                if !self.contains(&id) {
                    return Ok(None);
                }
                let properties = self
                    .platform
                    .properties(&id)
                    .ok_logged()
                    .unwrap_or_default();
                let timeline = self.platform.timeline(&id).unwrap_or_default();
                self.update(&id, |entry| {
                    entry.revision += 1;
                    let p = &mut entry.player;
                    p.kind = properties.kind;
                    p.title = properties.title;
                    p.author = properties.author;
                    p.thumbnail = properties.thumbnail;
                    p.timeline = timeline;
                    Self::schedule_retry(entry);
                });
            }
            MediaPlayersSysEvent::PlaybackChanged { id } => {
                if !self.contains(&id) {
                    return Ok(None);
                }
                let playing = self.platform.is_playing(&id).ok_logged();
                let controls = self.platform.available_controls(&id).unwrap_or_default();
                let timeline = self.platform.timeline(&id).ok();
                self.update(&id, |entry| {
                    let p = &mut entry.player;
                    if let Some(playing) = playing {
                        p.playing = playing;
                    }
                    p.available_controls = controls;
                    if let Some(timeline) = timeline {
                        p.timeline = timeline;
                    }
                });
                self.update_recommended_player();
            }
            MediaPlayersSysEvent::TimelineChanged { id } => {
                if !self.contains(&id) {
                    return Ok(None);
                }
                let timeline = self.platform.timeline(&id).unwrap_or_default();
                self.update(&id, |entry| entry.player.timeline = timeline);
            }
        }
        let after = self.players();
        Ok((before != after).then_some(after))
    }

    fn contains(&self, id: &str) -> bool {
        self.players.lock().iter().any(|entry| entry.id() == id)
    }

    fn update(&self, id: &str, change: impl FnOnce(&mut PlayerEntry)) {
        if let Some(entry) = self
            .players
            .lock()
            .iter_mut()
            .find(|entry| entry.id() == id)
        {
            change(entry);
            refresh_capabilities(&mut entry.player);
        }
    }

    fn sync_players(&self) -> Result<()> {
        let ids = self.platform.player_ids()?;
        let mut removed = Vec::new();
        self.players.lock().retain(|entry| {
            let keep = ids.iter().any(|id| id == entry.id());
            if !keep {
                removed.push(entry.id().to_owned());
            }
            keep
        });
        for id in removed {
            self.platform.release_player(&id);
        }
        // Retain insertion order when Windows reorders its collection.
        for id in ids {
            if self.contains(&id) {
                continue;
            }
            if let Some(mut player) = self.platform.load_player(&id).ok_logged() {
                refresh_capabilities(&mut player);
                let mut entry = PlayerEntry {
                    player,
                    revision: 0,
                    retry_pending: false,
                };
                Self::schedule_retry(&mut entry);
                self.players.lock().push(entry);
            }
        }
        self.update_recommended_player();
        Ok(())
    }

    fn schedule_retry(entry: &mut PlayerEntry) {
        if entry.retry_pending || entry.player.thumbnail.is_some() {
            return;
        }
        entry.retry_pending = true;
        let event = MediaPlayersSysEvent::RetryThumbnail {
            id: entry.id().to_owned(),
            revision: entry.revision,
        };
        std::thread::spawn(move || {
            std::thread::sleep(Duration::from_millis(300));
            Self::send(event);
        });
    }

    fn retry_thumbnail(&self, id: &str, revision: u64) {
        let mut fetch = false;
        self.update(id, |entry| {
            entry.retry_pending = false;
            if entry.revision != revision {
                Self::schedule_retry(entry);
            } else {
                fetch = entry.player.thumbnail.is_none();
            }
        });
        if fetch && let Ok(properties) = self.platform.properties(id) {
            self.update(id, |entry| {
                let p = &mut entry.player;
                if entry.revision == revision
                    && p.title == properties.title
                    && p.author == properties.author
                    && p.kind == properties.kind
                {
                    p.thumbnail = properties.thumbnail;
                }
            });
        }
    }

    fn update_recommended_player(&self) {
        let recommended = self.platform.recommended_player_id().ok();
        for entry in self.players.lock().iter_mut() {
            entry.player.default = Some(entry.id()) == recommended.as_deref();
        }
    }

    pub fn resolve(&self, app: &str, instance: Option<&str>) -> Result<MediaPlayer> {
        resolve_target(
            self.players.lock().iter().map(|entry| &entry.player),
            app,
            instance,
        )
        .cloned()
        .ok_or_else(|| "The media session changed, closed or is ambiguous".into())
    }

    pub fn is_live(&self, id: &str) -> bool {
        self.platform.is_live(id).unwrap_or(false)
    }

    pub fn skip_next(&self, app: &str, instance: Option<&str>) -> Result<()> {
        let p = self.resolve(app, instance)?;
        if !p.capabilities.next {
            return Err("This player does not support next track".into());
        }
        self.platform
            .skip_next(p.instance_id.as_deref().ok_or("Missing session")?)
    }

    pub fn skip_previous(&self, app: &str, instance: Option<&str>) -> Result<()> {
        let p = self.resolve(app, instance)?;
        if !p.capabilities.previous {
            return Err("This player does not support previous track".into());
        }
        self.platform
            .skip_previous(p.instance_id.as_deref().ok_or("Missing session")?)
    }

    pub fn toggle_play_pause(&self, app: &str, instance: Option<&str>) -> Result<()> {
        let p = self.resolve(app, instance)?;
        if !p.capabilities.toggle_play_pause {
            return Err("This player does not support play/pause".into());
        }
        self.platform
            .toggle_play_pause(p.instance_id.as_deref().ok_or("Missing session")?)
    }

    pub fn seek(&self, app: &str, position: i64, instance: Option<&str>) -> Result<()> {
        let p = self.resolve(app, instance)?;
        if !p.capabilities.seek {
            return Err("This player does not support seeking".into());
        }
        let id = p.instance_id.as_deref().ok_or("Missing session")?;
        let (min, max) = seek_range(&self.platform.timeline(id)?);
        if max <= min {
            return Err("Invalid seek range".into());
        }
        self.platform.seek(id, position.clamp(min, max))
    }
}
