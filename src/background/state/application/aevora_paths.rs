use std::ffi::OsString;
use std::path::{Path, PathBuf};

/// Keep existing resource labels readable while the serialized IDs stay compatible.
#[cfg(test)]
pub fn branded_label(upstream: &str) -> String {
    upstream.replace("Seelen UI", "Aevora")
}

fn absolute_override(value: Option<OsString>, default: &Path) -> PathBuf {
    let Some(value) = value else {
        return default.to_path_buf();
    };
    let candidate = PathBuf::from(value);
    let forbidden = |path: &Path| {
        path.components().any(|component| {
            let part = component.as_os_str().to_string_lossy();
            part == ".."
                || part
                    .trim_end_matches([' ', '.'])
                    .eq_ignore_ascii_case("com.seelen.seelen-ui")
        })
    };
    if candidate.is_absolute()
        && candidate.parent().is_some()
        && !forbidden(&candidate)
        && candidate != default
        && !candidate
            .ancestors()
            .find_map(|p| p.canonicalize().ok())
            .is_some_and(|p| forbidden(&p))
    {
        candidate
    } else {
        default.to_path_buf()
    }
}

/// Opt-in relocation of the local cache only; never moves or deletes an
/// existing profile. An explicit absolute path avoids any conflict with the
/// official application. Without the variable the independent cache path is used.
pub fn cache_override(default: &Path) -> PathBuf {
    absolute_override(std::env::var_os("AEVORA_CACHE_DIR"), default)
}

/// Opt-in relocation of the config/data folder. The active profile is only
/// moved by the explicit, backed-up migration script in scripts/.
pub fn data_override(default: &Path) -> PathBuf {
    absolute_override(std::env::var_os("AEVORA_DATA_DIR"), default)
}

/// Opt-in relocation of temporary files.
pub fn temp_override(default: &Path) -> PathBuf {
    absolute_override(std::env::var_os("AEVORA_TEMP_DIR"), default)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn brand_is_not_internal_identifier() {
        assert_eq!(branded_label("Seelen UI"), "Aevora");
        assert_eq!(branded_label("Seelen UI Service"), "Aevora Service");
        assert_eq!(slu_ipc::identity::APP_ID, "com.novafliex.aevora");
    }
    #[test]
    fn overrides_require_absolute_and_distinct_paths() {
        let default = Path::new(r"C:\Users\example\AppData\Local\com.novafliex.aevora");
        assert_eq!(absolute_override(None, default), default);
        assert_eq!(absolute_override(Some("relative".into()), default), default);
        assert_eq!(
            absolute_override(Some(default.as_os_str().to_owned()), default),
            default
        );
        for legacy in [
            r"C:\tmp\COM.SEELEN.SEELEN-UI",
            r"C:\tmp\com.seelen.seelen-ui\logs",
            r"C:\",
            r"C:\tmp\..\legacy",
        ] {
            assert_eq!(absolute_override(Some(legacy.into()), default), default);
        }
        let custom = Path::new(r"D:\Aevora\data");
        assert_eq!(
            absolute_override(Some(custom.as_os_str().to_owned()), default),
            custom
        );
    }
}
