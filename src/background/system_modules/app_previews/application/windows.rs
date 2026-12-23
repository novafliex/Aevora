mod live_previews;

use std::sync::Arc;

use image::RgbaImage;
use seelen_core::system_state::{LiveWindowPreviewState, WindowHandle, WindowPreviewTarget};
use win_screenshot::prelude::capture_window_ex;

use crate::{
    error::Result,
    platform::{
        hook::{HookManager, WindowEvent},
        window::{Window, WindowsWindowExt},
    },
    system_modules::app_previews::domain::{AppPreviewsSystem, PreviewsSysEvent},
};

/// The hook subscriptions last for the whole app lifetime. Live surfaces are owned here and
/// released through `clear_native_previews` on exit.
pub struct WindowsAppPreviews {
    live: Arc<live_previews::LivePreviewManager>,
}

impl AppPreviewsSystem for WindowsAppPreviews {
    fn create() -> Self {
        Self {
            live: Arc::new(live_previews::LivePreviewManager::create()),
        }
    }

    fn init<F>(&mut self, on_event: F) -> Result<()>
    where
        F: Fn(PreviewsSysEvent) + Send + Sync + 'static,
    {
        let live = Arc::clone(&self.live);
        HookManager::subscribe(move |(event, window)| {
            let hwnd = window.handle();
            if matches!(
                event,
                WindowEvent::RectChanged
                    | WindowEvent::ForegroundRectChanged
                    | WindowEvent::Unminimized
            ) {
                live.refresh_source(hwnd);
            }
            match event {
                // A chat notification or unread-count title update must not request synchronous painting.
                WindowEvent::RectChanged => {
                    on_event(PreviewsSysEvent::WindowChanged { hwnd })
                }
                WindowEvent::Unminimized => on_event(PreviewsSysEvent::WindowRestored { hwnd }),
                _ => {}
            }
        });
        Ok(())
    }

    fn clear_native_previews(&self) {
        self.live.clear_all();
    }

    fn update_live(
        &self,
        owner: WindowHandle,
        session: String,
        targets: Vec<WindowPreviewTarget>,
        opacity: u8,
    ) -> Result<LiveWindowPreviewState> {
        self.live.update(owner, session, targets, opacity)
    }

    fn clear_live(&self, owner: WindowHandle, session: &str) {
        self.live.clear(owner, session);
    }

    fn capture(&self, hwnd: WindowHandle) -> Result<Option<RgbaImage>> {
        let window = Window::from(hwnd);
        if !window.is_manageable_from_unelevated() || window.is_minimized() {
            return Ok(None);
        }

        // BitBlt reads the pixels the window already drew on screen: it never sends messages
        // to the target process. `PrintWindow` asks the application's UI thread to paint
        // synchronously (WM_PRINT), which freezes apps whose UI thread is busy (WeChat, QQ...),
        // so it must not be used for automatic captures.
        let buf = capture_window_ex(
            hwnd,
            win_screenshot::prelude::Using::BitBlt,
            win_screenshot::prelude::Area::ClientOnly,
            None,
            None,
        )
        .map_err(|_| "Failed to capture window")?;
        let raw = RgbaImage::from_raw(buf.width, buf.height, buf.pixels)
            .ok_or("Failed to create image")?;

        if buf.width == 0 || buf.height == 0 {
            return Ok(None);
        }

        Ok(Some(raw))
    }
}
