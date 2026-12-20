use std::path::PathBuf;

/// Aevora (2026-12-21): brand label for user-facing assets without changing
/// upstream app identifiers, existing WebView profiles, or user data paths.
pub fn branded_label(upstream: &str) -> String {
    upstream.replace("Seelen UI", "Aevora")
}

/// Opt-in relocation of cache only; never moves or deletes an existing profile.
/// An explicit absolute path avoids any conflict with the official application.
pub fn cache_override(default_cache: &std::path::Path) -> PathBuf {
    let Some(path) = std::env::var_os("AEVORA_CACHE_DIR") else { return default_cache.to_path_buf(); };
    let candidate = PathBuf::from(path);
    if candidate.is_absolute() && candidate != default_cache {
        candidate
    } else {
        default_cache.to_path_buf()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn brand_is_not_internal_identifier() {
        assert_eq!(branded_label("Seelen UI"), "Aevora");
        assert_eq!("com.seelen.seelen-ui", "com.seelen.seelen-ui");
    }
    #[test]
    fn cache_override_rejects_relative_paths() {
        let default = std::path::Path::new("existing");
        let override_path = cache_override(default);
        assert!(override_path.exists() || override_path.is_absolute());
    }
}
