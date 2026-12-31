use std::collections::HashSet;

use seelen_core::system_state::WindowIdentity;
use windows::Win32::{
    Foundation::ERROR_NO_MORE_FILES,
    System::{
        Diagnostics::ToolHelp::{
            CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW,
            TH32CS_SNAPPROCESS,
        },
        RemoteDesktop::ProcessIdToSessionId,
    },
};
use windows_core::Owned;

use crate::{error::Result, platform::process::Process, windows_api::WindowsApi};

/// Only reached for a windowless, iconless target. Check names in the snapshot first:
/// opening every process on a Dock click is slow and access can be denied for unrelated apps.
pub(crate) fn resident_process(
    paths: &HashSet<String>,
    owners: &[WindowIdentity],
) -> Result<Option<u32>> {
    let session = WindowsApi::current_session_id();
    let snapshot = unsafe { Owned::new(CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0)?) };
    let mut entry = PROCESSENTRY32W {
        dwSize: size_of::<PROCESSENTRY32W>() as u32,
        ..Default::default()
    };
    unsafe { Process32FirstW(*snapshot, &mut entry)? };
    loop {
        let pid = entry.th32ProcessID;
        let name = entry
            .szExeFile
            .split(|&c| c == 0)
            .next()
            .unwrap_or_default();
        let name = String::from_utf16_lossy(name).to_lowercase();
        let process = Process::from_id(pid);
        for owner in owners.iter().filter(|owner| owner.pid == pid) {
            if owner.process_created_at == 0 || process.created_at()? == owner.process_created_at {
                return Ok(Some(pid));
            }
        }
        if paths
            .iter()
            .any(|path| path.rsplit('/').next() == Some(&name))
        {
            let mut process_session = 0;
            unsafe { ProcessIdToSessionId(pid, &mut process_session)? };
            if process_session == session {
                let path = process
                    .exe_path()?
                    .to_string_lossy()
                    .to_lowercase()
                    .replace('\\', "/");
                if paths.contains(&path) || paths.contains(&name) {
                    return Ok(Some(pid));
                }
            }
        }
        // Any other failure means the process snapshot is incomplete, not that the app exited.
        if let Err(error) = unsafe { Process32NextW(*snapshot, &mut entry) } {
            if error.code() == ERROR_NO_MORE_FILES.to_hresult() {
                return Ok(None);
            }
            return Err(error.into());
        }
    }
}
