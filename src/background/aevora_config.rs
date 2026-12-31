//! Secure Aevora settings export.
//!
//! The frontend cannot choose the destination path or content. Only the real
//! built-in `@seelen/settings` webview can request an export; the backend
//! snapshots `FULL_STATE`, opens the native save dialog, validates the chosen
//! local path and atomically commits the JSON in the destination directory.

use std::{
    fs::{File, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
    sync::atomic::{AtomicU64, Ordering},
};

use tauri_plugin_dialog::DialogExt;

use crate::error::Result;

const MAX_EXPORT_BYTES: usize = 4 * 1024 * 1024;
/// Classic Win32 MAX_PATH (260 including the terminating NUL).
const MAX_EXPORT_PATH_UNITS: usize = 259;
const EXPORT_FILE_NAME: &str = "aevora-settings.json";
const SETTINGS_WIDGET_ID: &str = "@seelen/settings";

// GetDriveTypeW return values from Win32.
const DRIVE_REMOVABLE: u32 = 2;
const DRIVE_FIXED: u32 = 3;
const DRIVE_REMOTE: u32 = 4;
const DRIVE_RAMDISK: u32 = 6;

// FILE_ATTRIBUTE_REPARSE_POINT from Win32.
const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0400;

static NEXT_TEMP_FILE_ID: AtomicU64 = AtomicU64::new(0);

fn ensure_export_size(bytes: &[u8]) -> Result<()> {
    if bytes.len() > MAX_EXPORT_BYTES {
        return Err("Settings export is larger than 4 MiB".into());
    }
    Ok(())
}

#[cfg(test)]
fn serialize_settings_export(settings: &seelen_core::state::Settings) -> Result<Vec<u8>> {
    let bytes = serde_json::to_vec_pretty(settings)?;
    ensure_export_size(&bytes)?;
    Ok(bytes)
}

fn is_reserved_dos_name(component: &str) -> bool {
    let base = component
        .split('.')
        .next()
        .unwrap_or(component)
        .trim_end_matches([' ', '.'])
        .to_ascii_uppercase();
    if matches!(
        base.as_str(),
        "CON" | "PRN" | "AUX" | "NUL" | "CONIN$" | "CONOUT$"
    ) {
        return true;
    }
    let bytes = base.as_bytes();
    bytes.len() == 4
        && (base.starts_with("COM") || base.starts_with("LPT"))
        && bytes[3].is_ascii_digit()
}

fn validate_export_path_str(path: &str) -> Result<()> {
    let bytes = path.as_bytes();
    if bytes.len() < 4 || !bytes[0].is_ascii_alphabetic() || bytes[1] != b':' || bytes[2] != b'\\' {
        return Err("Settings export path must be an absolute local drive path".into());
    }
    if path[3..].contains(':') {
        return Err("Settings export path must not contain alternate data streams".into());
    }
    if path.encode_utf16().count() > MAX_EXPORT_PATH_UNITS {
        return Err("Settings export path is too long".into());
    }

    let rest = &path[3..];
    if rest.is_empty() || rest.ends_with('\\') {
        return Err("Settings export path must include a .json file name".into());
    }

    let mut file_name = "";
    let mut directory_components = 0;
    for component in rest.split('\\') {
        if component.is_empty() {
            return Err("Settings export path contains an empty component".into());
        }
        if component == "." || component == ".." {
            return Err("Settings export path must not contain relative components".into());
        }
        if component.starts_with(' ') || component.ends_with(' ') || component.ends_with('.') {
            return Err("Settings export path contains a special file name".into());
        }
        if component.encode_utf16().count() > 255 {
            return Err("Settings export path component is too long".into());
        }
        if component.chars().any(|ch| {
            ch < '\u{20}'
                || ch == '\u{7f}'
                || matches!(ch, '<' | '>' | '"' | '|' | '?' | '*' | ':' | '/' | '\\')
        }) {
            return Err("Settings export path contains invalid characters".into());
        }
        if is_reserved_dos_name(component) {
            return Err("Settings export path uses a reserved device name".into());
        }
        if !file_name.is_empty() {
            directory_components += 1;
        }
        file_name = component;
    }
    if directory_components == 0 {
        return Err("Settings export path must be inside a directory".into());
    }

    let (stem, extension) = file_name
        .rsplit_once('.')
        .ok_or("Settings export must be a .json file")?;
    if stem.is_empty() || !extension.eq_ignore_ascii_case("json") {
        return Err("Settings export must be a .json file".into());
    }
    Ok(())
}

fn has_reparse_point(attributes: u32) -> bool {
    attributes & FILE_ATTRIBUTE_REPARSE_POINT != 0
}

#[cfg(windows)]
fn is_reparse_point(metadata: &std::fs::Metadata) -> bool {
    use std::os::windows::fs::MetadataExt;
    has_reparse_point(metadata.file_attributes())
}

#[cfg(not(windows))]
fn is_reparse_point(metadata: &std::fs::Metadata) -> bool {
    metadata.file_type().is_symlink()
}

#[cfg(windows)]
fn ensure_local_writable_drive(path: &str) -> Result<()> {
    use windows::core::PCWSTR;

    let root = format!("{}\\", &path[..2]);
    let wide: Vec<u16> = root.encode_utf16().chain(std::iter::once(0)).collect();
    let drive_type = unsafe {
        windows::Win32::Storage::FileSystem::GetDriveTypeW(PCWSTR::from_raw(wide.as_ptr()))
    };
    match drive_type {
        DRIVE_FIXED | DRIVE_REMOVABLE | DRIVE_RAMDISK => Ok(()),
        DRIVE_REMOTE => Err(
            "Settings export path must be on a local drive; network drives are not allowed".into(),
        ),
        _ => Err("Settings export path must be on an available local drive".into()),
    }
}

#[cfg(not(windows))]
fn ensure_local_writable_drive(_path: &str) -> Result<()> {
    Err("Settings export is only supported on Windows".into())
}

/// Rejects missing/non-directory parents and any symlink, junction or other
/// reparse point on the path from the drive root to the destination's parent.
fn ensure_safe_parent_chain(path: &Path) -> Result<()> {
    for ancestor in path.ancestors().skip(1) {
        if ancestor.as_os_str().is_empty() {
            continue;
        }
        let metadata = match std::fs::symlink_metadata(ancestor) {
            Ok(metadata) => metadata,
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => {
                return Err("Settings export parent directory does not exist".into());
            }
            Err(err) => return Err(err.into()),
        };
        if is_reparse_point(&metadata) {
            return Err("Settings export path traverses a reparse point or link".into());
        }
        if !metadata.is_dir() {
            return Err("Settings export parent is not a directory".into());
        }
    }
    Ok(())
}

/// Returns whether the destination already exists as a regular file.
fn inspect_target(path: &Path) -> Result<bool> {
    match std::fs::symlink_metadata(path) {
        Ok(metadata) => {
            if is_reparse_point(&metadata) {
                return Err("Settings export target is a reparse point or link".into());
            }
            if !metadata.file_type().is_file() {
                return Err("Settings export target is not a regular file".into());
            }
            Ok(true)
        }
        Err(err) if err.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(err) => Err(err.into()),
    }
}

fn validate_export_target_os(path: &Path) -> Result<bool> {
    let raw = path
        .to_str()
        .ok_or("Settings export path is not valid Unicode")?;
    validate_export_path_str(raw)?;
    ensure_local_writable_drive(raw)?;
    ensure_safe_parent_chain(path)?;
    inspect_target(path)
}

fn revalidate_commit_target(path: &Path, existed: bool) -> Result<()> {
    ensure_safe_parent_chain(path)?;
    if inspect_target(path)? != existed {
        return Err("Settings export target changed during export; refusing to overwrite".into());
    }
    Ok(())
}

/// A temporary file in the destination directory. Dropping it without a
/// successful commit removes the temporary file.
struct TempExportFile {
    path: PathBuf,
    file: Option<File>,
    committed: bool,
}

impl TempExportFile {
    fn create(parent: &Path) -> Result<Self> {
        for _ in 0..32 {
            let id = NEXT_TEMP_FILE_ID.fetch_add(1, Ordering::Relaxed);
            let path = parent.join(format!(".aevora-export-{}-{}.tmp", std::process::id(), id));
            if path.to_string_lossy().encode_utf16().count() > MAX_EXPORT_PATH_UNITS {
                return Err("Settings export path is too long for a temporary file".into());
            }
            match OpenOptions::new().write(true).create_new(true).open(&path) {
                Ok(file) => {
                    return Ok(Self {
                        path,
                        file: Some(file),
                        committed: false,
                    });
                }
                Err(err) if err.kind() == std::io::ErrorKind::AlreadyExists => continue,
                Err(err) => return Err(err.into()),
            }
        }
        Err("Could not create a temporary export file".into())
    }

    fn write_all_synced(&mut self, bytes: &[u8]) -> Result<()> {
        let file = self
            .file
            .as_mut()
            .ok_or("Temporary export file is already closed")?;
        file.write_all(bytes)?;
        file.flush()?;
        file.sync_all()?;
        Ok(())
    }

    fn commit(mut self, target: &Path, existed: bool) -> Result<()> {
        // Close the handle before validating/renaming (required on Windows).
        self.file = None;
        revalidate_commit_target(target, existed)?;
        std::fs::rename(&self.path, target)?;
        self.committed = true;
        Ok(())
    }
}

impl Drop for TempExportFile {
    fn drop(&mut self) {
        if !self.committed {
            self.file = None;
            let _ = std::fs::remove_file(&self.path);
        }
    }
}

fn write_export_atomic(path: &Path, bytes: &[u8], existed: bool) -> Result<()> {
    let parent = path
        .parent()
        .ok_or("Settings export path has no parent directory")?;
    let mut temp = TempExportFile::create(parent)?;
    temp.write_all_synced(bytes)?;
    temp.commit(path, existed)
}

fn ensure_settings_webview(webview: &tauri::WebviewWindow) -> Result<()> {
    let label = crate::widgets::webview::WidgetWebviewLabel::try_from_raw(webview.label())?;
    if label.decoded != SETTINGS_WIDGET_ID || label.widget_id.to_string() != SETTINGS_WIDGET_ID {
        return Err("Settings export may only be called by the built-in Aevora Settings".into());
    }
    let bundled = crate::resources::RESOURCES
        .widgets
        .read_sync(&label.widget_id, |_, widget| {
            widget.metadata.internal.bundled
        })
        .unwrap_or(false);
    if !bundled {
        return Err("Settings export may only be called by the built-in Aevora Settings".into());
    }
    Ok(())
}

const ARCHIVE_VERSION: u64 = 1;

fn encode_archive(snapshot: &seelen_core::state::Settings) -> Result<Vec<u8>> {
    let mut value = serde_json::to_value(snapshot)?;
    value["aevoraSettingsVersion"] = ARCHIVE_VERSION.into();
    let bytes = serde_json::to_vec_pretty(&value)?;
    ensure_export_size(&bytes)?;
    Ok(bytes)
}

// Use the existing migrations, never the startup loader's fallback file or
// sibling YAML/shortcut files selected implicitly by a filename.
fn parse_archive(bytes: &[u8]) -> Result<seelen_core::state::Settings> {
    ensure_export_size(bytes)?;
    let mut data: serde_json::Value = serde_json::from_slice(bytes)?;
    let fields = data.as_object_mut().ok_or("Expected a settings object")?;
    if let Some(version) = fields.remove("aevoraSettingsVersion")
        && version.as_u64() != Some(ARCHIVE_VERSION)
    {
        return Err("Unsupported Aevora settings version".into());
    }
    if let Some(version) = fields.get("version")
        && version.as_u64() != Some(1)
    {
        return Err("Unsupported configuration version".into());
    }
    // v0 was the unversioned Windows export. Native settings.json stores
    // shortcut and application overrides separately; keep those when absent.
    if !fields
        .get("byWidget")
        .is_some_and(serde_json::Value::is_object)
        || !fields
            .get("language")
            .and_then(serde_json::Value::as_str)
            .is_some_and(|lang| !lang.trim().is_empty())
        || !fields.keys().any(|key| {
            matches!(
                key.as_str(),
                "monitorsV3" | "activeThemes" | "selectedThemes" | "performanceMode"
            )
        })
    {
        return Err(
            "Not an Aevora settings export: missing language, byWidget or layout fields".into(),
        );
    }
    let known = serde_json::to_value(seelen_core::state::Settings::default())?;
    for (key, supplied) in fields.iter() {
        if let Some(expected) = known.get(key) {
            let kind_ok = match expected {
                serde_json::Value::Bool(_) => supplied.is_boolean(),
                serde_json::Value::Array(_) => supplied.is_array(),
                serde_json::Value::Object(_) => supplied.is_object(),
                _ => true,
            };
            if !kind_ok {
                return Err(format!("Invalid value type: {key}").into());
            }
        }
    }
    let mut value: seelen_core::state::Settings = serde_json::from_value(data)?;
    value.migrate()?;
    value.sanitize()?;
    Ok(value)
}

fn read_archive(path: &Path) -> Result<(seelen_core::state::Settings, bool, bool)> {
    use std::io::Read;
    if !path
        .extension()
        .is_some_and(|ext| ext.eq_ignore_ascii_case("json"))
    {
        return Err("Choose a local JSON settings file".into());
    }
    if !validate_export_target_os(path)? {
        return Err("Backup file not found".into());
    }
    let file = File::open(path)?;
    let mut bytes = Vec::new();
    file.take(MAX_EXPORT_BYTES as u64 + 1)
        .read_to_end(&mut bytes)?;
    let parsed = parse_archive(&bytes)?;
    let object: serde_json::Value = serde_json::from_slice(&bytes)?;
    Ok((
        parsed,
        object.get("shortcuts").is_none(),
        object.get("byApp").is_none(),
    ))
}

fn backup_location() -> Result<PathBuf> {
    let parent = crate::utils::constants::SEELEN_COMMON
        .settings_path()
        .parent()
        .ok_or("Missing settings folder")?;
    let backups = parent.join("settings-backups");
    std::fs::create_dir_all(&backups)?;
    ensure_safe_parent_chain(&backups)?;
    Ok(backups)
}

fn archive_current(snapshot: &seelen_core::state::Settings) -> Result<PathBuf> {
    let path = backup_location()?.join(format!(
        "settings-{}-{}.json",
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis(),
        uuid::Uuid::new_v4()
    ));
    if validate_export_target_os(&path)? {
        return Err("Backup already exists".into());
    }
    write_export_atomic(&path, &encode_archive(snapshot)?, false)?;
    let (verified, _, _) = read_archive(&path)?;
    let mut expected = snapshot.clone();
    expected.sanitize()?;
    if serde_json::to_value(verified)? != serde_json::to_value(expected)? {
        return Err("Backup verification failed; operation cancelled".into());
    }
    Ok(path)
}

impl crate::tauri_handlers::Handlers {
    pub fn aevora_settings_archive(
        webview: tauri::WebviewWindow,
        action: String,
        file: Option<PathBuf>,
        expected: String,
    ) -> Result<String> {
        ensure_settings_webview(&webview)?;
        use crate::state::{FULL_STATE, StateManager};
        use crate::utils::constants::SEELEN_COMMON;
        if action == "folder" {
            let parent = SEELEN_COMMON
                .settings_path()
                .parent()
                .ok_or("Missing settings directory")?;
            return Ok(parent.to_string_lossy().into_owned());
        }
        if action == "backup" {
            return Ok(archive_current(&FULL_STATE.load().settings)?
                .to_string_lossy()
                .into_owned());
        }
        let (mut next, keep_shortcuts, keep_apps) = match action.as_str() {
            "import" | "restore" => read_archive(file.as_deref().ok_or("Choose a settings file")?)?,
            "reset" => (seelen_core::state::Settings::default(), false, false),
            _ => return Err("Unknown settings operation".into()),
        };
        next.sanitize()?;
        let baseline: seelen_core::state::Settings = serde_json::from_str(&expected)?;
        let mut backup = None;
        let mut previous = None;
        let attempt = StateManager::update_settings(|state| {
            if serde_json::to_value(&state.settings)? != serde_json::to_value(&baseline)? {
                return Err(
                    "Settings changed concurrently. Review the latest settings first.".into(),
                );
            }
            if keep_shortcuts {
                next.shortcuts = state.settings.shortcuts.clone();
            }
            if keep_apps {
                next.by_app = state.settings.by_app.clone();
            }
            backup = Some(archive_current(&state.settings)?);
            previous = Some(state.settings.clone());
            state.settings = next.clone();
            Ok(true)
        });
        let check = attempt.and_then(|()| -> Result<()> {
            let disk = seelen_core::state::Settings::load(SEELEN_COMMON.settings_path())?;
            if serde_json::to_value(disk)? != serde_json::to_value(&next)?
                || serde_json::to_value(&FULL_STATE.load().settings)?
                    != serde_json::to_value(&next)?
            {
                return Err(
                    "seelen_core::state::Settings readback differs from the applied settings"
                        .into(),
                );
            }
            Ok(())
        });
        if let Err(error) = check {
            if let Some(before) = previous {
                StateManager::update_settings(|state| {
                    let live = serde_json::to_value(&state.settings)?;
                    if live == serde_json::to_value(&before)? {
                        return Ok(false);
                    }
                    if live != serde_json::to_value(&next)? {
                        return Err("Settings changed concurrently. Automatic rollback cancelled to protect newer edits.".into());
                    }
                    state.settings = before;
                    Ok(true)
                })?;
            }
            return Err(error);
        }
        crate::backups::application::on_settings_saved();
        Ok(backup
            .ok_or("Missing pre-change backup")?
            .to_string_lossy()
            .into_owned())
    }

    pub async fn aevora_settings_export(webview: tauri::WebviewWindow) -> Result<bool> {
        ensure_settings_webview(&webview)?;

        // Snapshot before showing the dialog so the exported JSON is stable even
        // if settings change while the user is choosing a destination.
        let settings = crate::state::FULL_STATE.load().settings.clone();
        let bytes = encode_archive(&settings)?;
        let title = if settings.language.to_ascii_lowercase().starts_with("zh") {
            "导出 Aevora 配置"
        } else {
            "Export Aevora settings"
        };

        let (tx, rx) = tokio::sync::oneshot::channel();
        webview
            .dialog()
            .file()
            .set_title(title)
            .set_file_name(EXPORT_FILE_NAME)
            .add_filter("JSON", &["json"])
            .set_parent(&webview)
            .save_file(move |picked| {
                let _ = tx.send(picked);
            });

        let Some(file_path) = rx.await.map_err(|_| "Save dialog closed unexpectedly")? else {
            // Cancellation has no filesystem side effects.
            return Ok(false);
        };
        let path = file_path
            .into_path()
            .map_err(|_| "Selected export path is invalid")?;
        let existed = validate_export_target_os(&path)?;
        write_export_atomic(&path, &bytes, existed)?;
        Ok(true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn archive_round_trip_and_legacy() {
        let snapshot = seelen_core::state::Settings::default();
        let encoded = encode_archive(&snapshot).unwrap();
        let parsed = parse_archive(&encoded).unwrap();
        assert_eq!(parsed.language, snapshot.language);
        assert!(parse_archive(&serialize_settings_export(&snapshot).unwrap()).is_ok());
    }

    #[test]
    fn import_rejects_corruption_and_incompatible_versions() {
        for bad in [
            r#"{}"#,
            r#"[]"#,
            r#"{"language":"en","byWidget":[]}"#,
            r#"{"language":"zh","byWidget":{},"activeThemes":[],"aevoraSettingsVersion":2}"#,
            r#"{"language":"zh","byWidget":{},"hardwareAcceleration":42,"activeThemes":[]}"#,
        ] {
            assert!(parse_archive(bad.as_bytes()).is_err(), "{bad}");
        }
        assert!(parse_archive(&vec![b' '; MAX_EXPORT_BYTES + 1]).is_err());
    }

    fn test_dir(label: &str) -> PathBuf {
        static NEXT: AtomicU64 = AtomicU64::new(0);
        let dir = std::env::temp_dir().join(format!(
            "aevora-export-test-{}-{}-{}",
            label,
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn entry_names(dir: &Path) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(dir)
            .unwrap()
            .map(|entry| entry.unwrap().file_name().to_string_lossy().to_string())
            .collect();
        names.sort();
        names
    }

    #[test]
    fn accepts_local_json_paths() {
        for path in [
            r"C:\Users\alice\Documents\aevora-settings.json",
            r"D:\backup\my.settings.JSON",
            "C:\\导出\\aevora-settings.json",
        ] {
            assert!(validate_export_path_str(path).is_ok(), "{path}");
        }
    }

    #[test]
    fn rejects_non_local_device_unc_and_relative_paths() {
        for path in [
            "aevora-settings.json",
            r"C:aevora-settings.json",
            r"C:\",
            r"C:\aevora-settings.json",
            r"C:\folder\",
            r"\\server\share\aevora-settings.json",
            r"\\?\C:\tmp\aevora-settings.json",
            r"\\.\C:\tmp\aevora-settings.json",
            r"\Device\HarddiskVolume1\aevora-settings.json",
            "/tmp/aevora-settings.json",
            r"relative\aevora-settings.json",
        ] {
            assert!(validate_export_path_str(path).is_err(), "{path}");
        }
    }

    #[test]
    fn rejects_ads_reserved_names_and_special_components() {
        for path in [
            r"C:\tmp\aevora-settings.json:hidden",
            r"C:\tmp\aevora-settings.json::$DATA",
            r"C:\tmp\file:stream.json",
            r"C:\tmp\CON.json",
            r"C:\tmp\nul",
            r"C:\tmp\COM1.json",
            r"C:\tmp\LPT9.backup.json",
            r"C:\tmp\CON .txt.json",
            r"C:\tmp\file.json.",
            r"C:\tmp\file.json ",
            r"C:\tmp\ leading.json",
            r"C:\tmp\bad<name>.json",
            r"C:\tmp\bad|name.json",
            r"C:\tmp\bad?name.json",
            r"C:\tmp\bad*name.json",
            r#"C:\tmp\bad"name.json"#,
            "C:\\tmp\\bad\u{1}.json",
            r"C:\tmp\..\escape.json",
            r"C:\tmp\.\same.json",
            r"C:\tmp\\double.json",
            r"C:\tmp\notes.txt",
            r"C:\tmp\.json",
        ] {
            assert!(validate_export_path_str(path).is_err(), "{path:?}");
        }
    }

    #[test]
    fn rejects_over_long_paths() {
        let long = format!("C:\\{}\\x.json", "a".repeat(260));
        assert!(validate_export_path_str(&long).is_err());
    }

    #[test]
    fn enforces_the_four_mib_limit() {
        let at_limit = vec![b' '; MAX_EXPORT_BYTES];
        assert!(ensure_export_size(&at_limit).is_ok());
        let mut over_limit = at_limit;
        over_limit.push(b' ');
        assert!(ensure_export_size(&over_limit).is_err());
    }

    #[test]
    fn serializes_settings_snapshot_as_json() {
        let settings = seelen_core::state::Settings::default();
        let bytes = serialize_settings_export(&settings).unwrap();
        assert!(bytes.len() <= MAX_EXPORT_BYTES);
        assert!(serde_json::from_slice::<seelen_core::state::Settings>(&bytes).is_ok());
    }

    #[test]
    fn detects_reparse_point_attribute() {
        assert!(has_reparse_point(FILE_ATTRIBUTE_REPARSE_POINT));
        assert!(has_reparse_point(0x400 | 0x80));
        assert!(!has_reparse_point(0x80));
    }

    #[test]
    fn atomically_writes_and_replaces_without_temp_leftovers() {
        let dir = test_dir("write");
        let target = dir.join("aevora-settings.json");

        write_export_atomic(&target, br#"{"version":1}"#, false).unwrap();
        assert_eq!(fs::read(&target).unwrap(), br#"{"version":1}"#);

        write_export_atomic(&target, br#"{"version":2}"#, true).unwrap();
        assert_eq!(fs::read(&target).unwrap(), br#"{"version":2}"#);
        assert_eq!(entry_names(&dir), vec!["aevora-settings.json"]);

        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn cleans_up_temp_file_when_commit_is_rejected() {
        let dir = test_dir("cleanup");
        let target = dir.join("aevora-settings.json");
        fs::create_dir(&target).unwrap();

        assert!(write_export_atomic(&target, b"{}", true).is_err());
        assert_eq!(entry_names(&dir), vec!["aevora-settings.json"]);

        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn refuses_to_overwrite_a_target_created_during_export() {
        let dir = test_dir("race");
        let target = dir.join("aevora-settings.json");
        fs::write(&target, b"existing").unwrap();

        assert!(write_export_atomic(&target, b"new", false).is_err());
        assert_eq!(fs::read(&target).unwrap(), b"existing");
        assert_eq!(entry_names(&dir), vec!["aevora-settings.json"]);

        fs::remove_dir_all(&dir).unwrap();
    }
}
