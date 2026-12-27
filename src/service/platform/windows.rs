use slu_utils::windows::WindowsString;
use std::path::PathBuf;

use windows::Win32::{
    Foundation::{CloseHandle, ERROR_ALREADY_EXISTS, GetLastError},
    Security::SE_TCB_NAME,
    System::Threading::CreateMutexW,
    UI::{Shell::FOLDERID_LocalAppData, WindowsAndMessaging::SW_MINIMIZE},
};

use crate::{error::Result, windows_api::WindowsApi};

pub fn prepare_process() -> Result<()> {
    WindowsApi::set_process_dpi_aware()?;
    WindowsApi::enable_privilege(SE_TCB_NAME)?;
    Ok(())
}

// https://learn.microsoft.com/en-us/windows/win32/api/synchapi/nf-synchapi-createmutexw
pub fn claim_service_instance() -> Result<bool> {
    let session_id = WindowsApi::current_session_id();
    let mutex_name = format!("Local\\Aevora-Service-Instance-{session_id}");
    let mutex_name_wide = WindowsString::from_str(&mutex_name);
    // Fail closed on access/creation failure; never assume exclusive ownership.
    let handle = unsafe { CreateMutexW(None, true, mutex_name_wide.as_pcwstr())? };
    if unsafe { GetLastError() } == ERROR_ALREADY_EXISTS {
        unsafe { CloseHandle(handle)? };
        return Ok(false);
    }
    // Keep exclusive ownership until this process exits.
    Box::leak(Box::new(handle));
    Ok(true)
}

pub fn wait_for_native_shell() {
    WindowsApi::wait_for_native_shell();
}

pub fn minimize_console() {
    let window = WindowsApi::get_console_window();
    if !window.is_invalid() {
        let _ = WindowsApi::show_window(window.0 as _, SW_MINIMIZE.0);
    }
}

pub fn local_app_data() -> Result<PathBuf> {
    WindowsApi::known_folder(FOLDERID_LocalAppData)
}

pub fn logon_key() -> Result<String> {
    use windows::{
        Win32::System::{
            RemoteDesktop::{
                ProcessIdToSessionId, WTS_CURRENT_SERVER_HANDLE, WTSFreeMemory, WTSINFOW,
                WTSQuerySessionInformationW, WTSSessionInfo,
            },
            Threading::GetCurrentProcessId,
        },
        core::PWSTR,
    };
    unsafe {
        let mut session_id = 0;
        ProcessIdToSessionId(GetCurrentProcessId(), &mut session_id)?;
        let mut buffer = PWSTR::null();
        let mut bytes = 0;
        WTSQuerySessionInformationW(
            Some(WTS_CURRENT_SERVER_HANDLE),
            session_id,
            WTSSessionInfo,
            &mut buffer,
            &mut bytes,
        )?;
        let logon_time = if buffer.is_null() || (bytes as usize) < size_of::<WTSINFOW>() {
            None
        } else {
            Some((*buffer.0.cast::<WTSINFOW>()).LogonTime)
        };
        if !buffer.is_null() {
            WTSFreeMemory(buffer.0.cast());
        }
        let logon_time = logon_time
            .filter(|time| *time > 0)
            .ok_or("Unavailable Windows logon time")?;
        Ok(format!("{session_id:x}_{logon_time:x}"))
    }
}
