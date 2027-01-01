//! Let QQ Music display its own synchronized lyrics when no local LRC is available.
use crate::{
    error::Result,
    platform::window::{Window, WindowState, WindowsWindowExt},
    windows_api::WindowsApi,
};
use slu_utils::windows::Com;
use windows::{
    Win32::{
        Foundation::POINT,
        Graphics::Gdi::ScreenToClient,
        System::Variant::VARIANT,
        UI::Accessibility::{
            CUIAutomation, IUIAutomation, IUIAutomationInvokePattern,
            IUIAutomationLegacyIAccessiblePattern, TreeScope_Descendants, UIA_ButtonControlTypeId,
            UIA_ControlTypePropertyId, UIA_InvokePatternId, UIA_LegacyIAccessiblePatternId,
            UIA_NamePropertyId,
        },
        UI::WindowsAndMessaging::{GetClientRect, WM_LBUTTONDOWN, WM_LBUTTONUP},
    },
    core::BSTR,
};

pub(super) fn is_qq_music(id: &str) -> bool {
    id.rsplit(['\\', '/'])
        .next()
        .is_some_and(|name| name.eq_ignore_ascii_case("QQMusic.exe"))
}

pub(super) fn show_lyrics(current: impl Fn() -> bool) -> Result<bool> {
    Com::run_with_context(|| -> Result<bool> {
        let automation: IUIAutomation = Com::create_instance(&CUIAutomation)?;
        for window in Window::enumerate()? {
            if window.class() != "TXGuiFoundation"
                || !window.is_visible()
                || !window
                    .process()
                    .exe_name()
                    .is_ok_and(|name| is_qq_music(&name))
            {
                continue;
            }
            if !current() {
                return Ok(false);
            }
            if enable_lyrics(&automation, &window, &current)? {
                return Ok(true);
            }
            // The minimized QQ window can expose its state but have no usable
            // button bounds. Restore only its main window for this explicit action.
            if window.is_minimized() && !window.title().is_empty() && current() {
                window.set_state(WindowState::ShownNoActivate)?;
                std::thread::sleep(std::time::Duration::from_millis(200));
                let result = enable_lyrics(&automation, &window, &current);
                window.set_state(WindowState::Minimized)?;
                return result;
            }
        }
        Ok(false)
    })
}

fn enable_lyrics(
    automation: &IUIAutomation,
    window: &Window,
    current: &impl Fn() -> bool,
) -> Result<bool> {
    // The label describes the action, so invoking "close" would turn lyrics off.
    unsafe {
        let Ok(root) = automation.ElementFromHandle(window.hwnd()) else {
            return Ok(false);
        };
        let button = automation.CreatePropertyCondition(
            UIA_ControlTypePropertyId,
            &VARIANT::from(UIA_ButtonControlTypeId.0),
        )?;
        for attempt in 0..6 {
            let name = if attempt == 1 {
                "打开歌词"
            } else {
                "关闭歌词"
            };
            if attempt > 1 {
                std::thread::sleep(std::time::Duration::from_millis(100));
            }
            let label = automation
                .CreatePropertyCondition(UIA_NamePropertyId, &VARIANT::from(BSTR::from(name)))?;
            let condition = automation.CreateAndCondition(&button, &label)?;
            let Ok(control) = root.FindFirst(TreeScope_Descendants, &condition) else {
                continue;
            };
            if control.CurrentProcessId()? as u32 != window.process_id()
                || control.CurrentName()? != name
            {
                continue;
            }
            if !current() {
                return Ok(false);
            }
            if attempt != 1 {
                return Ok(true);
            }
            if control
                .GetCurrentPatternAs::<IUIAutomationInvokePattern>(UIA_InvokePatternId)
                .and_then(|action| action.Invoke())
                .is_ok()
            {
                continue;
            }
            if !current() {
                return Ok(false);
            }
            if control
                .GetCurrentPatternAs::<IUIAutomationLegacyIAccessiblePattern>(
                    UIA_LegacyIAccessiblePatternId,
                )
                .and_then(|legacy| legacy.DoDefaultAction())
                .is_ok()
            {
                continue;
            }
            // Some QQ builds expose the label but reject Invoke. Address only
            // the verified player's client area, never move the system cursor.
            if window.is_minimized() {
                return Ok(false);
            }
            let rect = control.CurrentBoundingRectangle()?;
            let mut center = POINT {
                x: rect.left.midpoint(rect.right),
                y: rect.top.midpoint(rect.bottom),
            };
            let mut client = Default::default();
            GetClientRect(window.hwnd(), &mut client)?;
            if rect.right <= rect.left
                || rect.bottom <= rect.top
                || !ScreenToClient(window.hwnd(), &mut center).as_bool()
                || !(0..client.right.min(32768)).contains(&center.x)
                || !(0..client.bottom.min(32768)).contains(&center.y)
                || control.CurrentName()? != name
            {
                return Ok(false);
            }
            if !current() {
                return Ok(false);
            }
            let point = (center.y << 16 | center.x) as isize;
            WindowsApi::post_message(window.hwnd(), WM_LBUTTONDOWN, 1, point)?;
            WindowsApi::post_message(window.hwnd(), WM_LBUTTONUP, 0, point)?;
        }
        Ok(false)
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn accepts_only_the_qq_music_executable() {
        assert!(super::is_qq_music(r"C:\Music\QQMusic.exe"));
        assert!(super::is_qq_music("qqmusic.EXE"));
        assert!(!super::is_qq_music("FakeQQMusic.exe"));
        assert!(!super::is_qq_music("QQMusic.exe.bak"));
    }

    #[test]
    #[ignore = "requires a running QQ Music instance and enables its desktop lyrics"]
    fn show_desktop_lyrics_live() {
        assert!(super::show_lyrics(|| true).unwrap());
    }
}
