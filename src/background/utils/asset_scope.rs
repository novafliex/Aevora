//! The custom asset protocol is shared by every widget webview. Keep the
//! existing display assets accessible, but do not serve private profile files
//! or browser storage from that origin.

use std::path::{Path, PathBuf};

#[derive(Debug, PartialEq, Eq)]
enum ProtectedPath {
    File(PathBuf),
    Directory(PathBuf),
}

fn protected_paths(data: &Path, cache: &Path, local: &Path) -> Vec<ProtectedPath> {
    let mut paths = vec![
        ProtectedPath::File(data.join("permissions.json")),
        ProtectedPath::File(data.join("clipboard_history.bin")),
        ProtectedPath::File(data.join(".backup")),
        ProtectedPath::Directory(local.join("logs")),
    ];
    // Include both current WebView2 profiles and the retired profile names;
    // those directories can contain cookies, local storage and browser databases.
    for name in ["gpu", "no-gpu", "gpu-unstable", "no-gpu-unstable"] {
        paths.push(ProtectedPath::Directory(cache.join(name)));
    }
    paths
}

fn profile_roots<'a>(data: &'a Path, cache: &'a Path) -> [&'a Path; 2] {
    [data, cache]
}

#[cfg(windows)]
pub fn restrict_private_assets() -> crate::error::Result<()> {
    use crate::{app::get_app_handle, utils::constants::SEELEN_COMMON};
    use tauri::Manager;

    let app = get_app_handle();
    let scope = app.asset_protocol_scope();
    // tauri.conf.json only knows the default $APPDATA/$APPCACHE locations.
    // AEVORA_DATA_DIR / AEVORA_CACHE_DIR can relocate the active profile, so
    // expose those roots just like the defaults; explicit forbids below still
    // take precedence over these allows.
    for root in profile_roots(SEELEN_COMMON.app_data_dir(), SEELEN_COMMON.app_cache_dir()) {
        scope.allow_directory(root, true)?;
    }
    // Resolve the active independent profile and any explicit data/cache
    // overrides rather than assuming the static $APPDATA/$APPCACHE locations.
    let local = app.path().app_local_data_dir()?;
    for entry in protected_paths(
        SEELEN_COMMON.app_data_dir(),
        SEELEN_COMMON.app_cache_dir(),
        &local,
    ) {
        match entry {
            ProtectedPath::File(path) => scope.forbid_file(path)?,
            ProtectedPath::Directory(path) => scope.forbid_directory(path, true)?,
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn profile_overrides_allow_active_roots_and_forbid_private_subpaths() {
        let data = Path::new("custom-data");
        let cache = Path::new("custom-cache");
        assert_eq!(profile_roots(data, cache), [data, cache]);
        let blocked = protected_paths(data, cache, Path::new("local-profile"));
        assert!(blocked.contains(&ProtectedPath::File(data.join("permissions.json"))));
        assert!(blocked.contains(&ProtectedPath::File(data.join("clipboard_history.bin"))));
        assert!(blocked.contains(&ProtectedPath::File(data.join(".backup"))));
        assert!(blocked.contains(&ProtectedPath::Directory(cache.join("gpu"))));
        // Active roots are allowed as a whole, but the sensitive files above
        // are explicitly forbidden (Tauri gives forbidden patterns precedence).
        assert!(!blocked.contains(&ProtectedPath::Directory(data.to_path_buf())));
        assert!(!blocked.contains(&ProtectedPath::Directory(cache.to_path_buf())));
    }

    #[test]
    fn profile_overrides_protect_sensitive_files_and_browser_storage_not_display_assets() {
        let data = Path::new("custom-data");
        let cache = Path::new("custom-cache");
        let local = Path::new("local-profile");
        let blocked = protected_paths(data, cache, local);
        assert!(blocked.contains(&ProtectedPath::File(data.join("permissions.json"))));
        assert!(blocked.contains(&ProtectedPath::File(data.join("clipboard_history.bin"))));
        assert!(blocked.contains(&ProtectedPath::File(data.join(".backup"))));
        assert!(blocked.contains(&ProtectedPath::Directory(local.join("logs"))));
        for profile in ["gpu", "no-gpu", "gpu-unstable", "no-gpu-unstable"] {
            assert!(blocked.contains(&ProtectedPath::Directory(cache.join(profile))));
        }
        assert!(!blocked.contains(&ProtectedPath::Directory(cache.to_path_buf())));
        assert!(!blocked.contains(&ProtectedPath::Directory(cache.join("gen-icon-pack"))));
        assert!(!blocked.contains(&ProtectedPath::Directory(data.join("wallpapers"))));
    }
}
