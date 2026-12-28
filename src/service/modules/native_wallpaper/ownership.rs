fn normalized(path: &str) -> String {
    path.replace('/', "\\").to_lowercase()
}

pub(super) fn paths_eq(a: &str, b: &str) -> bool {
    normalized(a) == normalized(b)
}

/// Check complete path components and an actual installation directory
/// boundary rather than substrings or a sibling directory's common prefix.
pub(super) fn owned_path(path: &str, app_id: &str, install_dir: Option<&str>) -> bool {
    let path = normalized(path);
    if path.split('\\').any(|part| {
        part == app_id || part == "com.seelen.seelen-ui" || part.starts_with("seelen.seelenui_")
    }) {
        return true;
    }
    install_dir.is_some_and(|dir| {
        let dir = normalized(dir);
        let dir = dir.trim_end_matches('\\');
        !dir.is_empty()
            && path
                .strip_prefix(dir)
                .is_some_and(|rest| rest.starts_with('\\'))
    })
}

pub(super) fn merge_original_paths(
    previous: &[(String, String)],
    current: &[(String, String)],
    is_managed: impl Fn(&str) -> bool,
) -> Option<Vec<(String, String)>> {
    let mut merged = previous.to_vec();
    let mut changed = false;
    for (monitor, wallpaper) in current {
        if is_managed(wallpaper) {
            continue;
        }
        if let Some((_, original)) = merged
            .iter_mut()
            .find(|(saved, _)| saved.eq_ignore_ascii_case(monitor))
        {
            if !paths_eq(original, wallpaper) {
                *original = wallpaper.clone();
                changed = true;
            }
        } else {
            merged.push((monitor.clone(), wallpaper.clone()));
            changed = true;
        }
    }
    changed.then_some(merged)
}

#[cfg(test)]
mod tests {
    use super::*;
    const APP: &str = "com.novafliex.aevora";
    const INSTALL: &str = r"C:\Program Files\Aevora";

    #[test]
    fn ownership_uses_directory_boundaries_and_exact_profile_components() {
        assert!(owned_path(
            r"c:/Program Files/Aevora/images/a.jpg",
            APP,
            Some(INSTALL)
        ));
        assert!(owned_path(
            r"C:\Users\x\com.novafliex.aevora\a.jpg",
            APP,
            None
        ));
        assert!(!owned_path(
            r"C:\Program Files\Aevora-backup\a.jpg",
            APP,
            Some(INSTALL)
        ));
        assert!(!owned_path(
            r"C:\Users\x\mycom.novafliex.aevora-copy\a.jpg",
            APP,
            None
        ));
        assert!(paths_eq(r"C:\A\B.jpg", "c:/a/b.JPG"));
    }

    #[test]
    fn manual_user_change_on_one_monitor_does_not_overwrite_other_originals() {
        let previous = [
            ("A".into(), "original-A".into()),
            ("B".into(), "original-B".into()),
            ("C".into(), "offline-C".into()),
        ];
        let current = [("a".into(), "managed".into()), ("b".into(), "new-B".into())];
        let result = merge_original_paths(&previous, &current, |path| path == "managed").unwrap();
        assert_eq!(
            result,
            [
                ("A".into(), "original-A".into()),
                ("B".into(), "new-B".into()),
                ("C".into(), "offline-C".into())
            ]
        );
    }

    #[test]
    fn partial_restore_or_failed_apply_does_not_create_a_new_original() {
        let previous = [("A".into(), "a.jpg".into()), ("B".into(), "b.jpg".into())];
        let current = [("A".into(), "a.jpg".into()), ("B".into(), "managed".into())];
        assert!(merge_original_paths(&previous, &current, |path| path == "managed").is_none());
    }
}
