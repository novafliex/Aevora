use windows::Win32::{Foundation::HWND, UI::WindowsAndMessaging::EVENT_OBJECT_SHOW};

use crate::{error::Result, platform::window::Window, widgets::weg::SeelenWeg};

impl SeelenWeg {
    pub fn process_raw_win_event(event: u32, origin_hwnd: HWND) -> Result<()> {
        // Explorer shares untitled XAML hosts between Snap Layouts, Snap Assist
        // and other flyouts. Never hide a host or its input/content children.
        // Wait for SHOW: the taskbar is still being initialized on CREATE.
        if event != EVENT_OBJECT_SHOW || !Self::should_hide_native_taskbar() {
            return Ok(());
        }
        let origin = Window::from(origin_hwnd);
        if matches!(
            origin.class().as_str(),
            "Shell_TrayWnd" | "Shell_SecondaryTrayWnd"
        ) {
            Self::queue_native_taskbar_hide();
        }
        Ok(())
    }
}
