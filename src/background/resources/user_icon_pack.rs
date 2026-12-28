use std::{
    io::Cursor,
    path::{Path, PathBuf},
};

use base64::{Engine, engine::general_purpose::STANDARD};
use seelen_core::{
    resource::{IconPackId, ResourceKind, SluResource, SluResourceFile},
    state::{Icon, IconPack, IconPackEntry},
};

use crate::{
    error::Result,
    resources::RESOURCES,
    state::StateManager,
    utils::{atomic_write_file, constants::SEELEN_COMMON},
};

const USER_PACK_ID: &str = "@user/custom-icons";
const USER_PACK_FOLDER: &str = "__user_custom_icons";
const MAX_ENCODED_ICON_BYTES: usize = 8 * 1024 * 1024;
const MAX_ICON_DIMENSION: u32 = 2048;
static PACK_WRITE_GATE: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

use super::custom_icon_files::{
    check_plain_directory, commit_new_icon, metadata_path, owned_icon_filename, remove_owned_icon,
    same_icon_basename,
};

fn pack_dir() -> PathBuf {
    SEELEN_COMMON.user_icons_path().join(USER_PACK_FOLDER)
}

fn with_icon(entry: IconPackEntry, icon_rel_path: String) -> IconPackEntry {
    match entry {
        IconPackEntry::Unique(mut u) => {
            let existing = u.icon.unwrap_or_default();
            u.icon = Some(Icon {
                base: Some(icon_rel_path),
                light: None,
                dark: None,
                mask: None,
                is_aproximately_square: existing.is_aproximately_square,
            });
            u.redirect = None;
            IconPackEntry::Unique(u)
        }
        IconPackEntry::Shared(mut s) => {
            s.icon = Icon {
                base: Some(icon_rel_path),
                light: None,
                dark: None,
                mask: None,
                is_aproximately_square: s.icon.is_aproximately_square,
            };
            IconPackEntry::Shared(s)
        }
        IconPackEntry::Custom(mut c) => {
            c.icon = Icon {
                base: Some(icon_rel_path),
                light: None,
                dark: None,
                mask: None,
                is_aproximately_square: c.icon.is_aproximately_square,
            };
            IconPackEntry::Custom(c)
        }
    }
}

async fn load_or_create_pack(dir: &Path) -> Result<(IconPack, PathBuf)> {
    if let Some(path) = metadata_path(dir)? {
        let pack = IconPack::load(dir).await?;
        if pack.id != IconPackId::from(USER_PACK_ID) {
            return Err(
                "Unexpected custom icon pack identity; existing metadata was preserved".into(),
            );
        }
        return Ok((pack, path));
    }
    let mut pack = IconPack {
        id: USER_PACK_ID.into(),
        ..Default::default()
    };
    pack.metadata.internal.path = dir.to_path_buf();
    Ok((pack, dir.join("metadata.yml")))
}

fn decode_png(input: &str) -> Result<Vec<u8>> {
    if input.len() > MAX_ENCODED_ICON_BYTES {
        return Err("Custom icon exceeds the maximum encoded size".into());
    }
    let bytes = STANDARD.decode(input)?;
    let reader = image::ImageReader::with_format(Cursor::new(&bytes), image::ImageFormat::Png);
    let (width, height) = reader.into_dimensions()?;
    if width == 0 || height == 0 || width > MAX_ICON_DIMENSION || height > MAX_ICON_DIMENSION {
        return Err("Custom icon has unsupported dimensions".into());
    }
    // Check the entire image, not only its header, before saving it.
    image::load_from_memory_with_format(&bytes, image::ImageFormat::Png)?;
    Ok(bytes)
}

async fn encode_pack(pack: &IconPack, path: &Path) -> Result<Vec<u8>> {
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default();
    Ok(match extension {
        "yml" | "yaml" => serde_yaml::to_string(pack)?.into_bytes(),
        "json" => serde_json::to_vec_pretty(pack)?,
        "slu" => {
            let mut container = SluResourceFile::load(path).await?;
            container.data = serde_json::to_value(pack)?.into();
            let mut bytes = Vec::new();
            container.encode(&mut bytes)?;
            bytes
        }
        _ => return Err("Unsupported custom icon metadata extension".into()),
    })
}

fn entry_icon(entry: &IconPackEntry) -> Option<&Icon> {
    match entry {
        IconPackEntry::Unique(entry) => entry.icon.as_ref(),
        IconPackEntry::Shared(entry) => Some(&entry.icon),
        IconPackEntry::Custom(entry) => Some(&entry.icon),
    }
}

fn retire_old_icon(dir: &Path, pack: &IconPack, old_rel: Option<String>) {
    let Some(filename) = old_rel.as_deref().and_then(owned_icon_filename) else {
        return;
    };
    let still_referenced = pack
        .entries
        .iter()
        .chain(&pack.remote_entries)
        .filter_map(entry_icon)
        .chain(pack.missing.iter())
        .any(|icon| {
            [&icon.base, &icon.light, &icon.dark, &icon.mask]
                .into_iter()
                .flatten()
                .any(|reference| same_icon_basename(reference, &filename))
        });
    if !still_referenced {
        if let Err(error) = remove_owned_icon(dir, &filename) {
            log::warn!("Failed to retire old custom icon: {error}");
        }
    }
}

impl crate::tauri_handlers::Handlers {
    pub async fn register_user_custom_app_icon(
        icon_base64: String,
        entry: IconPackEntry,
    ) -> Result<()> {
        let _guard = PACK_WRITE_GATE.lock().await;
        // Invalid input or damaged existing metadata must leave the pack untouched.
        let bytes = tokio::task::spawn_blocking(move || decode_png(&icon_base64)).await??;
        let dir = pack_dir();
        let icon_dir = dir.join("icons");
        tokio::fs::create_dir_all(&dir).await?;
        check_plain_directory(&dir)?;
        let (mut pack, metadata) = load_or_create_pack(&dir).await?;
        tokio::fs::create_dir_all(&icon_dir).await?;
        check_plain_directory(&icon_dir)?;

        let old_rel = pack
            .find_similar(&entry)
            .and_then(entry_icon)
            .and_then(|icon| icon.base.clone());
        let filename = format!("{}.png", uuid::Uuid::new_v4().simple());
        pack.add_entry(with_icon(entry, format!("icons/{filename}")));
        let metadata_bytes = encode_pack(&pack, &metadata).await?;
        commit_new_icon(
            &icon_dir.join(&filename),
            &bytes,
            &metadata,
            &metadata_bytes,
            atomic_write_file,
        )?;

        // Keep the old image until the resource manager has accepted the new pack.
        RESOURCES.load(&ResourceKind::IconPack, &dir).await?;

        let pack_id: IconPackId = USER_PACK_ID.into();
        StateManager::update_settings(|state| {
            state.settings.active_icon_packs.retain(|id| id != &pack_id);
            state.settings.active_icon_packs.push(pack_id);
            Ok(true)
        })?;

        RESOURCES.emit_icon_packs();
        retire_old_icon(&dir, &pack, old_rel);
        Ok(())
    }

    pub async fn delete_user_custom_app_icon(entry: IconPackEntry) -> Result<()> {
        let _guard = PACK_WRITE_GATE.lock().await;
        let dir = pack_dir();
        match std::fs::symlink_metadata(&dir) {
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
            Err(error) => return Err(error.into()),
            Ok(_) => check_plain_directory(&dir)?,
        }
        let (mut pack, metadata) = load_or_create_pack(&dir).await?;
        let Some(existing) = pack.find_similar(&entry) else {
            return Ok(());
        };
        let old_rel = entry_icon(existing).and_then(|icon| icon.base.clone());
        pack.entries.retain(|e| !e.matches(&entry));
        atomic_write_file(&metadata, &encode_pack(&pack, &metadata).await?)?;

        RESOURCES.load(&ResourceKind::IconPack, &dir).await?;
        RESOURCES.emit_icon_packs();
        retire_old_icon(&dir, &pack, old_rel);
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use seelen_core::state::CustomIconPackEntry;

    struct TestDir(PathBuf);
    impl TestDir {
        fn new() -> Self {
            let path =
                std::env::temp_dir().join(format!("aevora-custom-icon-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(path.join("icons")).unwrap();
            Self(path)
        }
    }
    impl Drop for TestDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn validates_png_before_touching_existing_files() {
        let mut png = Cursor::new(Vec::new());
        image::DynamicImage::new_rgba8(8, 8)
            .write_to(&mut png, image::ImageFormat::Png)
            .unwrap();
        let bytes = png.into_inner();
        assert_eq!(decode_png(&STANDARD.encode(&bytes)).unwrap(), bytes);
        assert!(decode_png("not base64").is_err());
        assert!(decode_png(&STANDARD.encode(b"not png")).is_err());
        assert!(decode_png(&STANDARD.encode(&bytes[..bytes.len() / 2])).is_err());
        assert!(decode_png(&"A".repeat(MAX_ENCODED_ICON_BYTES + 1)).is_err());
        let mut oversized = Cursor::new(Vec::new());
        image::DynamicImage::new_rgba8(MAX_ICON_DIMENSION + 1, 1)
            .write_to(&mut oversized, image::ImageFormat::Png)
            .unwrap();
        assert!(decode_png(&STANDARD.encode(oversized.into_inner())).is_err());
    }

    #[tokio::test]
    async fn damaged_metadata_is_not_replaced_with_a_default_pack() {
        let dir = TestDir::new();
        let metadata = dir.0.join("metadata.yml");
        let damaged = b"entries: [invalid yaml";
        std::fs::write(&metadata, damaged).unwrap();
        assert!(load_or_create_pack(&dir.0).await.is_err());
        assert_eq!(std::fs::read(metadata).unwrap(), damaged);
    }

    #[tokio::test]
    async fn unexpected_pack_identity_is_not_overwritten() {
        let dir = TestDir::new();
        let path = dir.0.join("metadata.yml");
        let pack = IconPack {
            id: "@other/pack".into(),
            ..Default::default()
        };
        let metadata = encode_pack(&pack, &path).await.unwrap();
        std::fs::write(&path, &metadata).unwrap();
        assert!(load_or_create_pack(&dir.0).await.is_err());
        assert_eq!(std::fs::read(path).unwrap(), metadata);
    }

    #[tokio::test]
    async fn preserves_legacy_json_metadata_path_and_identity() {
        let dir = TestDir::new();
        let (pack, default_path) = load_or_create_pack(&dir.0).await.unwrap();
        assert_eq!(default_path, dir.0.join("metadata.yml"));
        let json = dir.0.join("metadata.json");
        std::fs::write(&json, encode_pack(&pack, &json).await.unwrap()).unwrap();
        let (loaded, existing_path) = load_or_create_pack(&dir.0).await.unwrap();
        assert_eq!(existing_path, json);
        assert_eq!(loaded.id, IconPackId::from(USER_PACK_ID));
    }

    #[test]
    fn retirement_preserves_referenced_and_non_editor_assets() {
        let dir = TestDir::new();
        let owned = dir.0.join("icons/abc.png");
        let unmanaged = dir.0.join("icons/other.png");
        std::fs::write(&owned, b"old").unwrap();
        std::fs::write(&unmanaged, b"manual").unwrap();
        let mut pack = IconPack::default();
        pack.entries
            .push(IconPackEntry::Custom(CustomIconPackEntry {
                key: "test".into(),
                icon: Icon {
                    light: Some("./icons\\ABC.PNG".into()),
                    ..Default::default()
                },
            }));
        retire_old_icon(&dir.0, &pack, Some("icons/abc.png".into()));
        assert!(owned.exists());
        pack.entries.clear();
        retire_old_icon(&dir.0, &pack, Some("icons/abc.png".into()));
        assert!(!owned.exists());
        retire_old_icon(&dir.0, &pack, Some("icons/other.png".into()));
        assert!(unmanaged.exists());
    }
}
