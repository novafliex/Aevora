#[cfg(windows)]
mod windows;

use std::{
    collections::{HashMap, HashSet},
    sync::{
        Arc, OnceLock,
        atomic::{AtomicU64, Ordering},
    },
    time::{Duration, Instant},
};

use seelen_core::system_state::{
    LiveWindowPreviewState, UserAppWindowColors, UserAppWindowPreview, WindowHandle,
    WindowIdentity, WindowPreviewTarget,
};

use crate::{
    error::{Result, ResultLogExt},
    event_manager, get_tokio_handle,
    system_modules::apps::{UserAppWinEvent, UserAppsManager},
    utils::lock_free::{SyncHashMap, TracedMutex},
};

use super::domain::{
    AppPreviewsSystem, PreviewsEvent, PreviewsSysEvent, encode_preview, image_hash,
    sample_edge_colors, shrink_capture,
};

#[cfg(windows)]
type Platform = windows::WindowsAppPreviews;

/// Let the content settle before taking a background snapshot.
const CAPTURE_DEBOUNCE: Duration = Duration::from_millis(350);
const BACKGROUND_CAPTURE_INTERVAL: Duration = Duration::from_secs(15);
/// A restored window takes a moment to draw its content.
const RESTORED_CAPTURE_DELAY: Duration = Duration::from_millis(300);
/// Snapshot fallbacks (windows DWM could not compose live) are refreshed at most this often:
/// each capture is encoded and broadcast to every webview.
const FALLBACK_REFRESH: Duration = Duration::from_secs(1);

static MANAGER: OnceLock<AppPreviewsManager> = OnceLock::new();

pub struct AppPreviewsManager {
    platform: Platform,
    previews: SyncHashMap<WindowHandle, PreviewEntry>,
    /// One-by-one capture queue, processed by a dedicated thread.
    capture_tx: crossbeam_channel::Sender<CaptureKey>,
    pending: TracedMutex<HashSet<CaptureKey>>,
}

event_manager!(AppPreviewsManager, PreviewsEvent);

impl AppPreviewsManager {
    pub fn instance() -> &'static Self {
        MANAGER.get_or_init(|| {
            let mut m = AppPreviewsManager::create();
            m.init().log_error();
            m
        })
    }

    /// `None` until something requested previews: shutdown must not spin the manager up.
    pub fn get_if_initialized() -> Option<&'static Self> {
        MANAGER.get()
    }

    fn create() -> Self {
        let (capture_tx, capture_rx) = crossbeam_channel::unbounded::<CaptureKey>();
        std::thread::Builder::new()
            .name("win-capture-queue".into())
            .spawn(move || {
                for key in capture_rx {
                    let manager = Self::instance();
                    if crate::platform::session::is_interactive() {
                        manager.capture(key).log_error();
                    }
                    manager.pending.lock().remove(&key);
                }
            })
            .log_error();

        Self {
            platform: Platform::create(),
            previews: SyncHashMap::new(),
            capture_tx,
            pending: TracedMutex::new(HashSet::new()),
        }
    }

    fn init(&mut self) -> Result<()> {
        let apps = UserAppsManager::instance();
        for hwnd in apps.interactable_windows.map(|w| w.id.handle) {
            self.register_window(hwnd);
        }

        UserAppsManager::subscribe(|event| {
            let manager = Self::instance();
            match event {
                UserAppWinEvent::Added(hwnd) => manager.register_window(hwnd),
                UserAppWinEvent::Updated(_) => {}
                UserAppWinEvent::Removed(hwnd) => {
                    if manager.previews.remove(&hwnd).is_some() {
                        Self::send(PreviewsEvent::Cleaned { hwnd });
                    }
                }
            }
        });

        self.platform.init(|event| {
            let manager = Self::instance();
            match event {
                PreviewsSysEvent::WindowChanged { hwnd } => {
                    if let Some(key) = manager.background_candidate(hwnd) {
                        manager.request_capture(key);
                    }
                }
                PreviewsSysEvent::WindowRestored { hwnd } => {
                    if let Some(key) = manager.previews.get(&hwnd, |entry| entry.key) {
                        get_tokio_handle().spawn(async move {
                            tokio::time::sleep(RESTORED_CAPTURE_DELAY).await;
                            manager.request_capture(key);
                        });
                    }
                }
            }
        })
    }

    fn register_window(&self, hwnd: WindowHandle) {
        static NEXT_REGISTRATION: AtomicU64 = AtomicU64::new(0);
        let key = CaptureKey {
            hwnd,
            registration: NEXT_REGISTRATION.fetch_add(1, Ordering::Relaxed),
        };
        self.previews.upsert(
            hwnd,
            PreviewEntry {
                key,
                preview: None,
                colors: None,
                requested: None,
                last_background_capture: None,
            },
        );
        self.request_capture(key);
    }

    // Avoid an OS visibility query for every placement event during a drag.
    fn background_candidate(&self, hwnd: WindowHandle) -> Option<CaptureKey> {
        self.previews
            .get(&hwnd, |entry| entry.can_capture().then_some(entry.key))
            .flatten()
    }

    fn request_capture(&self, key: CaptureKey) {
        // Recheck visibility after a restore, outside the cache lock.
        if !crate::platform::window::Window::from(key.hwnd).is_visible() {
            return;
        }
        let scheduled = self.previews.get(&key.hwnd, |entry| {
            if entry.key != key || !entry.can_capture() {
                return false;
            }
            entry.last_background_capture = Some(Instant::now());
            true
        });

        // The 15 s throttle already excludes a second request during the 350 ms
        // settle period. Share the runtime timer instead of a thread per window.
        if scheduled == Some(true) {
            get_tokio_handle().spawn(async move {
                tokio::time::sleep(CAPTURE_DEBOUNCE).await;
                Self::instance().queue_capture(key);
            });
        }
    }

    fn queue_capture(&self, key: CaptureKey) {
        let inserted = self.pending.lock().insert(key);
        if inserted && self.capture_tx.send(key).is_err() {
            self.pending.lock().remove(&key);
        }
    }

    /// Refresh only visible snapshot fallbacks, at most once per [`FALLBACK_REFRESH`].
    pub fn refresh_fallback(&self, hwnd: WindowHandle) {
        let mut requested = None;
        self.previews.get(&hwnd, |entry| {
            if entry
                .requested
                .is_none_or(|time| time.elapsed() >= FALLBACK_REFRESH)
            {
                entry.requested = Some(Instant::now());
                requested = Some(entry.key);
            }
        });
        if let Some(key) = requested {
            self.queue_capture(key);
        }
    }

    fn capture(&self, key: CaptureKey) -> Result<()> {
        if !crate::platform::session::is_interactive() || crate::platform::session::is_locked() {
            return Ok(());
        }
        let hwnd = key.hwnd;
        if self.previews.get(&hwnd, |entry| entry.key) != Some(key) {
            return Ok(());
        }
        let Some(image) = self.platform.capture(hwnd)? else {
            return Ok(());
        };
        log::trace!("captured window ({hwnd:x})");

        let image = shrink_capture(image);

        let hash = image_hash(&image);

        let needs_update = self
            .previews
            .get(&hwnd, |entry| {
                entry.key == key && entry.preview.as_ref().is_none_or(|p| p.hash != hash)
            })
            .unwrap_or(false);

        if !needs_update {
            return Ok(());
        }
        let colors = sample_edge_colors(&image);
        let preview = Arc::new(encode_preview(image, hash)?);
        let updated = self.previews.get(&hwnd, |entry| {
            if entry.key != key {
                return false;
            }
            entry.preview = Some(preview);
            entry.colors = Some(colors);
            true
        });
        if updated != Some(true) {
            return Ok(());
        }
        Self::send(PreviewsEvent::Captured { hwnd });
        Self::send(PreviewsEvent::ColorsUpdated { hwnd });
        Ok(())
    }

    pub fn clear_native_previews(&self) {
        self.platform.clear_native_previews();
    }

    pub fn update_live(
        &self,
        owner: WindowHandle,
        session: String,
        targets: Vec<WindowPreviewTarget>,
        opacity: u8,
    ) -> Result<LiveWindowPreviewState> {
        self.platform.update_live(owner, session, targets, opacity)
    }
    pub fn clear_live(&self, owner: WindowHandle, session: &str) {
        self.platform.clear_live(owner, session);
    }

    pub fn previews(&self) -> HashMap<WindowIdentity, UserAppWindowPreview> {
        // The command returns owned values. Copy their data only after releasing the cache lock.
        self.shared_previews()
            .into_iter()
            .map(|(id, preview)| (id, Arc::unwrap_or_clone(preview)))
            .collect()
    }

    /// Event serialization only needs a stable snapshot, not a copy of every base64 image.
    pub fn shared_previews(&self) -> HashMap<WindowIdentity, Arc<UserAppWindowPreview>> {
        let identities = interactable_identities();
        let mut map = HashMap::with_capacity(identities.len());
        self.previews.for_each(|(k, v)| {
            if let (Some(id), Some(preview)) = (identities.get(k), &v.preview) {
                map.insert(*id, Arc::clone(preview));
            }
        });
        map
    }

    pub fn colors(&self) -> HashMap<WindowIdentity, UserAppWindowColors> {
        let identities = interactable_identities();
        let mut map = HashMap::new();
        self.previews.for_each(|(k, v)| {
            if let (Some(id), Some(colors)) = (identities.get(k), &v.colors) {
                map.insert(*id, colors.clone());
            }
        });
        map
    }
}

/// A handle can be reused while an earlier timer or capture is still in flight.
#[derive(Clone, Copy, PartialEq, Eq, Hash)]
struct CaptureKey {
    hwnd: WindowHandle,
    registration: u64,
}

struct PreviewEntry {
    key: CaptureKey,
    preview: Option<Arc<UserAppWindowPreview>>,
    colors: Option<UserAppWindowColors>,
    requested: Option<Instant>,
    last_background_capture: Option<Instant>,
}

impl PreviewEntry {
    fn can_capture(&self) -> bool {
        self.last_background_capture
            .is_none_or(|last| last.elapsed() >= BACKGROUND_CAPTURE_INTERVAL)
    }
}

/// Identities of the tracked app windows by handle, taken while they were alive: a preview can
/// outlive its window until it is cleaned, and a destroyed window can't be queried anymore.
fn interactable_identities() -> HashMap<WindowHandle, WindowIdentity> {
    UserAppsManager::instance()
        .interactable_windows
        .map(|w| (w.id.handle, w.id))
        .into_iter()
        .collect()
}

