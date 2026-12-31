//! Stage and sync all split settings files before replacing any primary.
//! Ordinary replace failures roll back already replaced primaries. This is
//! not a crash-atomic journal: process/power loss between renames remains a
//! recovery case, with per-file last-good backups.
use std::{
    fs::{self, OpenOptions},
    io::{self, Write},
    path::{Path, PathBuf},
};

pub(super) fn fallback_path(path: &Path) -> PathBuf {
    let mut name = path.as_os_str().to_owned();
    name.push(".last-good");
    name.into()
}

pub(super) struct SettingsFile {
    pub path: PathBuf,
    pub bytes: Vec<u8>,
    pub valid_backup: fn(&[u8]) -> bool,
}

struct StagedFile {
    path: PathBuf,
    preserve: bool,
}

impl StagedFile {
    fn write(target: &Path, bytes: &[u8]) -> io::Result<Self> {
        let parent = target.parent().unwrap_or_else(|| Path::new("."));
        let path = parent.join(format!(".aevora-settings-{}.tmp", uuid::Uuid::new_v4()));
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&path)?;
        let staged = Self {
            path,
            preserve: false,
        };
        let result = file.write_all(bytes).and_then(|()| file.sync_all());
        drop(file);
        result?;
        Ok(staged)
    }
}

impl Drop for StagedFile {
    fn drop(&mut self) {
        if !self.preserve {
            let _ = fs::remove_file(&self.path);
        }
    }
}

struct PendingFile {
    target: PathBuf,
    candidate: StagedFile,
    previous: Option<StagedFile>,
    backup: Option<StagedFile>,
}

pub(super) fn replace_files(files: Vec<SettingsFile>) -> io::Result<()> {
    replace_files_with(files, |source, target| fs::rename(source, target))
}

fn replace_files_with(
    files: Vec<SettingsFile>,
    replace: impl Fn(&Path, &Path) -> io::Result<()>,
) -> io::Result<()> {
    let mut pending = Vec::new();
    for SettingsFile {
        path,
        bytes,
        valid_backup,
    } in files
    {
        let existing = match fs::read(&path) {
            Ok(bytes) => Some(bytes),
            Err(error) if error.kind() == io::ErrorKind::NotFound => None,
            Err(error) => return Err(error),
        };
        if existing.as_ref() == Some(&bytes) {
            continue;
        }
        let candidate = StagedFile::write(&path, &bytes)?;
        let previous = existing
            .as_ref()
            .map(|value| StagedFile::write(&path, value))
            .transpose()?;
        let backup = existing
            .as_ref()
            .filter(|value| valid_backup(value))
            .map(|value| StagedFile::write(&path, value))
            .transpose()?;
        pending.push(PendingFile {
            target: path,
            candidate,
            previous,
            backup,
        });
    }

    // All staging and validation completed before primary files can change.
    for file in &pending {
        if let Some(backup) = &file.backup {
            replace(&backup.path, &fallback_path(&file.target))?;
        }
    }

    for index in 0..pending.len() {
        let file = &pending[index];
        if let Err(error) = replace(&file.candidate.path, &file.target) {
            let mut rollback_errors = Vec::new();
            for committed in pending[..index].iter_mut().rev() {
                let rollback = match &committed.previous {
                    Some(previous) => replace(&previous.path, &committed.target),
                    None => fs::remove_file(&committed.target),
                };
                if let Err(rollback_error) = rollback {
                    if let Some(previous) = &mut committed.previous {
                        previous.preserve = true;
                        rollback_errors.push(format!(
                            "{}: {rollback_error}; recovery copy: {}",
                            committed.target.display(),
                            previous.path.display()
                        ));
                    } else {
                        rollback_errors
                            .push(format!("{}: {rollback_error}", committed.target.display()));
                    }
                }
            }
            if rollback_errors.is_empty() {
                return Err(error);
            }
            return Err(io::Error::new(
                error.kind(),
                format!(
                    "{error}; settings rollback incomplete: {}",
                    rollback_errors.join("; ")
                ),
            ));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    struct TestDir(PathBuf);
    impl TestDir {
        fn new() -> Self {
            let path =
                std::env::temp_dir().join(format!("aevora-settings-test-{}", uuid::Uuid::new_v4()));
            fs::create_dir(&path).unwrap();
            Self(path)
        }
        fn path(&self, name: &str) -> PathBuf {
            self.0.join(name)
        }
        fn assert_no_temps(&self) {
            assert!(fs::read_dir(&self.0).unwrap().all(|entry| {
                !entry
                    .unwrap()
                    .file_name()
                    .to_string_lossy()
                    .starts_with(".aevora-settings-")
            }));
        }
    }
    impl Drop for TestDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn file(path: PathBuf, bytes: &[u8]) -> SettingsFile {
        SettingsFile {
            path,
            bytes: bytes.to_vec(),
            valid_backup: |bytes| bytes.starts_with(b"valid"),
        }
    }

    #[test]
    fn staging_error_leaves_existing_primary_unchanged() {
        let dir = TestDir::new();
        let first = dir.path("first.json");
        let second = dir.path("second.json");
        fs::write(&first, b"valid old").unwrap();
        fs::create_dir(&second).unwrap();
        assert!(
            replace_files(vec![
                file(first.clone(), b"valid new"),
                file(second, b"new")
            ])
            .is_err()
        );
        assert_eq!(fs::read(&first).unwrap(), b"valid old");
        assert!(!fallback_path(&first).exists());
        dir.assert_no_temps();
    }

    #[test]
    fn late_replace_failure_restores_previous_files_and_removes_new_files() {
        let dir = TestDir::new();
        let first = dir.path("first.json");
        let added = dir.path("added.json");
        let last = dir.path("last.yml");
        fs::write(&first, b"valid old").unwrap();
        fs::write(&last, b"valid last").unwrap();
        let result = replace_files_with(
            vec![
                file(first.clone(), b"new first"),
                file(added.clone(), b"new file"),
                file(last.clone(), b"new last"),
            ],
            |source, target| {
                if target == last {
                    Err(io::Error::other("injected late failure"))
                } else {
                    fs::rename(source, target)
                }
            },
        );
        assert!(result.is_err());
        assert_eq!(fs::read(&first).unwrap(), b"valid old");
        assert_eq!(fs::read(&last).unwrap(), b"valid last");
        assert!(!added.exists());
        dir.assert_no_temps();
    }

    #[test]
    fn successful_write_keeps_valid_backup_and_preserves_existing_backup_for_corrupt_file() {
        let dir = TestDir::new();
        let first = dir.path("first.json");
        let second = dir.path("second.json");
        let unchanged = dir.path("unchanged.json");
        fs::write(&first, b"valid old").unwrap();
        fs::write(&second, b"corrupt").unwrap();
        fs::write(fallback_path(&second), b"valid previous").unwrap();
        fs::write(&unchanged, b"valid same").unwrap();
        replace_files(vec![
            file(first.clone(), b"valid new"),
            file(second.clone(), b"valid repaired"),
            file(unchanged.clone(), b"valid same"),
        ])
        .unwrap();
        assert_eq!(fs::read(&first).unwrap(), b"valid new");
        assert_eq!(fs::read(fallback_path(&first)).unwrap(), b"valid old");
        assert_eq!(fs::read(&second).unwrap(), b"valid repaired");
        assert_eq!(fs::read(fallback_path(&second)).unwrap(), b"valid previous");
        assert!(!fallback_path(&unchanged).exists());
        dir.assert_no_temps();
    }
    #[test]
    fn rollback_failure_keeps_a_recovery_copy() {
        use std::cell::Cell;
        let dir = TestDir::new();
        let first = dir.path("first.json");
        let last = dir.path("last.json");
        fs::write(&first, b"old corrupt bytes").unwrap();
        fs::write(&last, b"valid last").unwrap();
        let first_attempts = Cell::new(0);
        let failure = replace_files_with(
            vec![
                file(first.clone(), b"new first"),
                file(last.clone(), b"new last"),
            ],
            |source, target| {
                if target == first {
                    first_attempts.set(first_attempts.get() + 1);
                    if first_attempts.get() > 1 {
                        return Err(io::Error::other("injected rollback failure"));
                    }
                }
                if target == last {
                    return Err(io::Error::other("injected late replacement failure"));
                }
                fs::rename(source, target)
            },
        )
        .unwrap_err();
        assert!(failure.to_string().contains("rollback incomplete"));
        let copy = fs::read_dir(&dir.0)
            .unwrap()
            .map(|entry| entry.unwrap().path())
            .find(|path| {
                path.file_name()
                    .unwrap()
                    .to_string_lossy()
                    .starts_with(".aevora-settings-")
            })
            .expect("original data must remain recoverable");
        assert_eq!(fs::read(copy).unwrap(), b"old corrupt bytes");
    }

    #[test]
    fn real_settings_save_load_preserves_split_and_legacy_inline_formats() {
        use super::super::Settings;
        let dir = TestDir::new();
        let main = dir.path("settings.json");
        let mut settings = Settings {
            language: "zh".to_owned(),
            polling_interval: 42,
            ..Settings::default()
        };
        settings.shortcuts.enabled = false;
        settings.save(&main).unwrap();
        let json: serde_json::Value = serde_json::from_slice(&fs::read(&main).unwrap()).unwrap();
        assert!(json.get("shortcuts").is_none());
        assert!(json.get("byApp").is_none());
        assert!(dir.path("settings_shortcuts.json").exists());
        assert!(dir.path("settings_by_app.yml").exists());
        let loaded = Settings::load(&main).unwrap();
        assert_eq!(loaded.language, "zh");
        assert_eq!(loaded.polling_interval, 42);
        assert!(!loaded.shortcuts.enabled);

        let inline = dir.path("legacy.json");
        fs::write(&inline, serde_json::to_vec(&settings).unwrap()).unwrap();
        let loaded_inline = Settings::load(&inline).unwrap();
        assert_eq!(loaded_inline.polling_interval, 42);
        assert!(!loaded_inline.shortcuts.enabled);
    }
}
