//! OS primitives of the service process itself (not owned by any module).
//!
//! The public API is the contract: it only forwards to the native module aliased as `imp`, so a
//! new OS has to provide the same free functions and the compiler lists whatever is missing.

#[cfg(windows)]
mod windows;

#[cfg(windows)]
use self::windows as imp;

use std::path::PathBuf;

use crate::error::Result;

/// Prepares the process to run as the service: DPI awareness and the privileges it needs.
pub fn prepare_process() -> Result<()> {
    imp::prepare_process()
}

/// Claim exclusive service ownership for this session. False means another
/// instance owns the mutex; errors must never be treated as safe ownership.
pub fn claim_service_instance() -> Result<bool> {
    imp::claim_service_instance()
}

/// Blocks until the native shell is ready (5 seconds max), so the app is not launched before it.
pub fn wait_for_native_shell() {
    imp::wait_for_native_shell()
}

/// Minimizes the console window attached to the process, if any (local development).
pub fn minimize_console() {
    imp::minimize_console()
}

/// Per user local data folder of Seelen UI (logs, saved state).
pub fn local_data_dir() -> Result<PathBuf> {
    Ok(imp::local_app_data()?.join(slu_ipc::identity::APP_ID))
}

/// Stable for the current Windows logon, not a potentially recycled session ID.
pub fn logon_key() -> Result<String> {
    imp::logon_key()
}
