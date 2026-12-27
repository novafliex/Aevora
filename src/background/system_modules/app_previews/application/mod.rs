mod capture_ticket;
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
    event_manager,
    system_modules::apps::{UserAppWinEvent, UserAppsManager},
    utils::lock_free::{SyncHashMap, TracedMutex},
};

use capture_ticket::CaptureTicket;

use super::domain::{
    AppPreviewsSystem, PreviewsEvent, PreviewsSysEvent, encode_preview, image_hash,
    sample_edge_colors, shrink_capture,
};

#[cfg(windows)]
type Platform = windows::WindowsAppPreviews;

/// Captures of the same window are debounced by this interval.
const CAPTURE_DEBOUNCE: Duration = Duration::from_millis(350);
const BACKGROUND_CAPTURE_INTERVAL: Duration = Duration::from_secs(15);
/// A restored window takes a moment to draw its content.
const RESTORED_CAPTURE_DELAY: Duration = Duration::from_millis(300);
/// Snapshot fallbacks (windows DWM could not compose live) are refreshed at most this often:
/// each capture is encoded and broadcast to every webview.
const FALLBACK_REFRESH: Duration = Duration::from_secs(1);

static MANAGER: OnceLock<AppPreviewsManager> = OnceLock::new();
static CAPTURE_GENERATION: AtomicU64 = AtomicU64::new(0);
type Ticket = CaptureTicket<WindowIdentity>;
const MAX_PENDING_CAPTURES: usize = 128;

pub struct AppPreviewsManager {
    platform: Platform,
    previews: SyncHashMap<WindowHandle, PreviewEntry>,
    /// One-by-one capture queue, processed by a dedicated thread.
    capture_tx: crossbeam_channel::Sender<Ticket>,
    pending: Arc<TracedMutex<HashSet<Ticket>>>,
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
        let (capture_tx, capture_rx) = crossbeam_channel::bounded::<Ticket>(MAX_PENDING_CAPTURES);
        std::thread::Builder::new()
            .name("win-capture-queue".into())
            .spawn(move || {
                for ticket in capture_rx {
                    let manager = Self::instance();
                    if crate::platform::session::is_interactive() {
                        manager.capture(ticket).log_error();
                    }
                    manager.pending.lock().remove(&ticket);
                }
            })
            .log_error();

        Self {
            platform: Platform::create(),
            previews: SyncHashMap::new(),
            capture_tx,
            pending: Arc::new(TracedMutex::new(HashSet::new())),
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
                PreviewsSysEvent::WindowChanged { hwnd } => manager.request_capture(hwnd),
                PreviewsSysEvent::WindowRestored { hwnd } => {
                    let ticket = manager.previews.get(&hwnd, |entry| entry.ticket);
                    if let Some(ticket) = ticket {
                        crate::get_tokio_handle().spawn(async move {
                            tokio::time::sleep(RESTORED_CAPTURE_DELAY).await;
                            if let Some(manager) = Self::get_if_initialized()
                                && manager.current_ticket(&ticket)
                            {
                                manager.request_capture(hwnd);
                            }
                        });
                    }
                }
            }
        })
    }

    fn register_window(&self, hwnd: WindowHandle) {
        let ticket = Ticket {
            hwnd,
            identity: crate::platform::window::Window::from(hwnd).id(),
            generation: CAPTURE_GENERATION.fetch_add(1, Ordering::Relaxed),
        };
        self.previews.upsert(
            hwnd,
            PreviewEntry {
                ticket,
                preview: None,
                colors: None,
                requested: None,
                last_background_capture: None,
            },
        );
        self.request_capture(hwnd);
    }

    /// Only the registered (interactable) windows are captured.
    fn request_capture(&self, hwnd: WindowHandle) {
        // Never force an application to paint for a hidden/minimized window. Snapshot
        // previews are consumed by the visible rail/preview only; a restored window is
        // requested again by PreviewsSysEvent::WindowRestored.
        let window = crate::platform::window::Window::from(hwnd);
        if !window.is_visible() {
            return;
        }
        let ticket = self
            .previews
            .get(&hwnd, |entry| {
                // PrintWindow may ask the application's UI thread to paint. Cap
                // background calls independently from visible fallback requests.
                if entry
                    .last_background_capture
                    .is_none_or(|last| last.elapsed() >= BACKGROUND_CAPTURE_INTERVAL)
                {
                    entry.last_background_capture = Some(Instant::now());
                    Some(entry.ticket)
                } else {
                    None
                }
            })
            .flatten();
        if let Some(ticket) = ticket {
            // A Debounce per registered HWND would reserve an OS thread for
            // every running window. Use the existing async timer runtime and
            // one bounded native capture queue instead.
            let pending = self.pending.clone();
            let sender = self.capture_tx.clone();
            crate::get_tokio_handle().spawn(async move {
                tokio::time::sleep(CAPTURE_DEBOUNCE).await;
                Self::enqueue(ticket, &pending, &sender);
            });
        }
    }

    fn enqueue(
        ticket: Ticket,
        pending: &TracedMutex<HashSet<Ticket>>,
        sender: &crossbeam_channel::Sender<Ticket>,
    ) {
        let inserted = pending.lock().insert(ticket);
        if inserted && sender.try_send(ticket).is_err() {
            pending.lock().remove(&ticket);
        }
    }

    fn queue_capture(&self, ticket: Ticket) {
        if !self
            .previews
            .get(&ticket.hwnd, |entry| entry.ticket.matches(&ticket))
            .unwrap_or(false)
        {
            return;
        }
        Self::enqueue(ticket, &self.pending, &self.capture_tx);
    }

    /// Refresh only visible snapshot fallbacks, at most once per FALLBACK_REFRESH.
    pub fn refresh_fallback(&self, id: WindowIdentity) {
        let ticket = self
            .previews
            .get(&id.handle, |entry| {
                if (id.is_handle_only() || id == entry.ticket.identity)
                    && entry
                        .requested
                        .is_none_or(|time| time.elapsed() >= FALLBACK_REFRESH)
                {
                    entry.requested = Some(Instant::now());
                    Some(entry.ticket)
                } else {
                    None
                }
            })
            .flatten();
        if let Some(ticket) = ticket {
            self.queue_capture(ticket);
        }
    }

    fn current_ticket(&self, ticket: &Ticket) -> bool {
        !ticket.identity.is_handle_only()
            && self
                .previews
                .get(&ticket.hwnd, |entry| entry.ticket.matches(ticket))
                .unwrap_or(false)
            && crate::platform::window::Window::from(ticket.hwnd).id() == ticket.identity
    }

    fn capture(&self, ticket: Ticket) -> Result<()> {
        if !crate::platform::session::is_interactive()
            || crate::platform::session::is_locked()
            || !self.current_ticket(&ticket)
        {
            return Ok(());
        }
        let hwnd = ticket.hwnd;
        let Some(image) = self.platform.capture(hwnd)? else {
            return Ok(());
        };
        if !crate::platform::session::is_interactive()
            || crate::platform::session::is_locked()
            || !self.current_ticket(&ticket)
        {
            return Ok(());
        }
        log::trace!("captured window ({hwnd:x})");

        let image = shrink_capture(image);
        let hash = image_hash(&image);

        let unchanged_or_stale = self
            .previews
            .get(&hwnd, |entry| {
                !entry.ticket.matches(&ticket)
                    || entry.preview.as_ref().is_some_and(|p| p.hash == hash)
            })
            .unwrap_or(true);
        if unchanged_or_stale {
            return Ok(());
        }
        let colors = sample_edge_colors(&image);
        let preview = encode_preview(image, hash)?;
        if !crate::platform::session::is_interactive()
            || crate::platform::session::is_locked()
            || !self.current_ticket(&ticket)
        {
            return Ok(());
        }
        let published = self
            .previews
            .get(&hwnd, |entry| {
                if !entry.ticket.matches(&ticket) {
                    return false;
                }
                entry.preview = Some(preview);
                entry.colors = Some(colors);
                true
            })
            .unwrap_or(false);
        if published {
            Self::send(PreviewsEvent::Captured { hwnd });
            Self::send(PreviewsEvent::ColorsUpdated { hwnd });
        }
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
        let identities = interactable_identities();
        let mut map = HashMap::new();
        self.previews.for_each(|(k, v)| {
            if let (Some(id), Some(preview)) = (identities.get(k), &v.preview) {
                if *id == v.ticket.identity {
                    map.insert(*id, preview.clone());
                }
            }
        });
        map
    }

    pub fn colors(&self) -> HashMap<WindowIdentity, UserAppWindowColors> {
        let identities = interactable_identities();
        let mut map = HashMap::new();
        self.previews.for_each(|(k, v)| {
            if let (Some(id), Some(colors)) = (identities.get(k), &v.colors) {
                if *id == v.ticket.identity {
                    map.insert(*id, colors.clone());
                }
            }
        });
        map
    }
}

struct PreviewEntry {
    ticket: Ticket,
    preview: Option<UserAppWindowPreview>,
    colors: Option<UserAppWindowColors>,
    requested: Option<Instant>,
    last_background_capture: Option<Instant>,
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
