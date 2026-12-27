use super::super::domain::{is_ignored_entry, is_ignored_file, max_scan_depth};
use seelen_core::system_state::FolderType;
use std::path::{Path, PathBuf};

/// Stable ordering prevents unchanged folders from repeatedly sending a large
/// snapshot solely because the filesystem enumerated entries differently.
pub(super) fn scan_folder(base_path: &Path, folder: FolderType) -> Vec<PathBuf> {
    let mut files: Vec<PathBuf> = walkdir::WalkDir::new(base_path)
        .follow_links(false)
        .max_depth(max_scan_depth(folder))
        .into_iter()
        .filter_entry(|entry| entry.depth() == 0 || !is_ignored_entry(entry.path()))
        .filter_map(|entry| entry.ok())
        .filter(|entry| {
            let kind = entry.file_type();
            // Keep explicit file symlinks as before, but avoid an additional
            // metadata lookup for every normal file and never traverse links.
            (kind.is_file() || (kind.is_symlink() && entry.path().is_file()))
                && !is_ignored_file(entry.path())
        })
        .map(|entry| entry.into_path())
        .collect();
    files.sort_unstable();
    files.dedup();
    files
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn scan_prunes_case_varied_build_dirs_but_not_the_known_folder_root() {
        let root = std::env::temp_dir()
            .join(format!("aevora-index-test-{}", std::process::id()))
            .join("build");
        fs::create_dir_all(root.join("Node_Modules")).unwrap();
        fs::create_dir_all(root.join(".GIT")).unwrap();
        fs::write(root.join("Node_Modules/ignore.txt"), "fixture").unwrap();
        fs::write(root.join(".GIT/ignore.txt"), "fixture").unwrap();
        fs::write(root.join("Z.txt"), "fixture").unwrap();
        fs::write(root.join("A.txt"), "fixture").unwrap();
        fs::write(root.join("private.PEM"), "fixture").unwrap();
        let expected = vec![root.join("A.txt"), root.join("Z.txt")];
        assert_eq!(scan_folder(&root, FolderType::Documents), expected);
        assert_eq!(scan_folder(&root, FolderType::Documents), expected);
        fs::remove_dir_all(root.parent().unwrap()).unwrap();
    }
}
