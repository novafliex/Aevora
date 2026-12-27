use serde::{Serialize, de::DeserializeOwned};
use std::{
    fs::{self, File},
    io::{self, Read, Write},
    path::Path,
    sync::atomic::{AtomicU64, Ordering},
};

const MAX_BACKUP_BYTES: usize = 8 * 1024 * 1024;
static SEQUENCE: AtomicU64 = AtomicU64::new(0);

pub(super) fn load<T: DeserializeOwned>(path: &Path) -> io::Result<Option<T>> {
    let file = match File::open(path) {
        Ok(file) => file,
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error),
    };
    let mut bytes = Vec::new();
    file.take((MAX_BACKUP_BYTES + 1) as u64)
        .read_to_end(&mut bytes)?;
    if bytes.len() > MAX_BACKUP_BYTES {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "Native wallpaper backup too large",
        ));
    }
    serde_json::from_slice(&bytes)
        .map(Some)
        .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))
}

/// Same-directory, create-new temporary file, flush before atomic rename.
/// A crash or write failure cannot truncate the previous user's backup.
pub(super) fn save<T: Serialize>(path: &Path, value: &T) -> io::Result<()> {
    let bytes = serde_json::to_vec_pretty(value)
        .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))?;
    if bytes.len() > MAX_BACKUP_BYTES {
        return Err(io::Error::new(
            io::ErrorKind::InvalidData,
            "Native wallpaper backup too large",
        ));
    }
    let parent = path
        .parent()
        .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidInput, "Missing backup parent"))?;
    fs::create_dir_all(parent)?;
    let temporary = path.with_extension(format!(
        "{}.{}.tmp",
        std::process::id(),
        SEQUENCE.fetch_add(1, Ordering::Relaxed)
    ));
    let mut file = File::create_new(&temporary)?;
    let result = file.write_all(&bytes).and_then(|_| file.sync_all());
    drop(file);
    let result = result.and_then(|_| fs::rename(&temporary, path));
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result
}

pub(super) fn remove(path: &Path) -> io::Result<()> {
    match fs::remove_file(path) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error),
    }
}

/// Try every monitor even if one fails, but retain the first failure so the
/// caller knows not to delete the original backup.
pub(super) fn restore_each<T, E>(
    items: impl IntoIterator<Item = T>,
    mut apply: impl FnMut(T) -> Result<(), E>,
) -> Result<(), E> {
    let mut first = None;
    for item in items {
        if let Err(error) = apply(item) {
            if first.is_none() {
                first = Some(error);
            }
        }
    }
    first.map_or(Ok(()), Err)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    fn fixture() -> std::path::PathBuf {
        let root = std::env::temp_dir().join(format!(
            "aevora-wall-backup-{}-{}",
            std::process::id(),
            SEQUENCE.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir_all(&root).unwrap();
        root
    }

    #[test]
    fn save_replaces_valid_backup_atomically_and_absence_is_explicit() {
        let root = fixture();
        let path = root.join("state.json");
        assert!(load::<Value>(&path).unwrap().is_none());
        save(&path, &json!({"original":"old"})).unwrap();
        save(&path, &json!({"original":"new"})).unwrap();
        assert_eq!(
            load::<Value>(&path).unwrap(),
            Some(json!({"original":"new"}))
        );
        assert_eq!(fs::read_dir(&root).unwrap().count(), 1);
        remove(&path).unwrap();
        remove(&path).unwrap();
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn corrupt_backup_is_not_absence_and_failed_replace_leaves_target_intact() {
        let root = fixture();
        let path = root.join("state.json");
        fs::write(&path, b"{broken").unwrap();
        assert_eq!(
            load::<Value>(&path).unwrap_err().kind(),
            io::ErrorKind::InvalidData
        );
        assert_eq!(fs::read(&path).unwrap(), b"{broken");
        fs::remove_file(&path).unwrap();
        fs::create_dir(&path).unwrap();
        assert!(save(&path, &json!({"original":"new"})).is_err());
        assert!(path.is_dir());
        assert_eq!(fs::read_dir(&root).unwrap().count(), 1);
        fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn restore_attempts_every_monitor_but_returns_the_first_failure() {
        let mut attempted = Vec::new();
        let result = restore_each([1, 2, 3], |monitor| {
            attempted.push(monitor);
            if monitor == 2 {
                Err("second monitor unavailable")
            } else {
                Ok(())
            }
        });
        assert_eq!(attempted, [1, 2, 3]);
        assert_eq!(result, Err("second monitor unavailable"));
    }
}
