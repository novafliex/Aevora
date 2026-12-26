//! Windows product identity shared by the GUI, CLI and supervisor.
pub const APP_ID: &str = "com.novafliex.aevora";
pub const APP_EXE: &str = "aevora.exe";
pub const SERVICE_EXE: &str = "aevora-service.exe";
pub const TASK_FOLDER: &str = r"\Aevora";
pub const TASK_NAME: &str = "Aevora Service";

/// Probe only. Never create, signal, wait on or take ownership of the other desktop's mutex.
#[cfg(windows)]
pub fn legacy_shell_running(session: u32) -> bool {
    use windows::Win32::{
        Foundation::{CloseHandle, ERROR_FILE_NOT_FOUND},
        System::Threading::{OpenMutexW, SYNCHRONIZATION_SYNCHRONIZE},
    };
    ["Seelen-UI", "Seelen-UI-Service"].iter().any(|name| {
        let path = windows::core::HSTRING::from(format!(r"Local\{name}-Instance-{session}"));
        match unsafe { OpenMutexW(SYNCHRONIZATION_SYNCHRONIZE, false, &path) } {
            Ok(handle) => {
                let _ = unsafe { CloseHandle(handle) };
                true
            }
            Err(e) => e.code() != ERROR_FILE_NOT_FOUND.to_hresult(),
        }
    })
}
