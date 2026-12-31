//! Versioned, non-destructive layout storage for Aevora native components.
//! Added by Fliex's Aevora project, 2026-12-21.
//! SPDX-License-Identifier: AGPL-3.0-or-later

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};
use std::{
    collections::{BTreeMap, HashSet},
    fmt, fs, io,
    path::Path,
};

pub const LAYOUT_VERSION: u32 = 1;
pub const CLASSIC_ID: &str = "aevora-classic";
const MAX_LAYOUT_BYTES: u64 = 4 * 1024 * 1024;
const MAX_LAYOUTS: usize = 64;
const MAX_ZONES: usize = 64;
const MAX_ITEMS: usize = 512;
const MAX_EXTENT: i32 = 32_768;

type Extra = Map<String, Value>;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LayoutError {
    Io(String),
    Json(String),
    Invalid(String),
    UnsupportedVersion(u32),
    TooLarge,
    NotInitialized,
    StaleRevision { expected: u64, actual: u64 },
    ReadOnlyClassic,
    NotFound(String),
    Duplicate(String),
}

impl fmt::Display for LayoutError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Io(e) => write!(f, "Layout I/O: {e}"),
            Self::Json(e) => write!(f, "Layout JSON: {e}"),
            Self::Invalid(e) => write!(f, "Invalid layout: {e}"),
            Self::UnsupportedVersion(version) => write!(f, "Unsupported layout version {version}"),
            Self::TooLarge => f.write_str("Layout document exceeds the permitted size"),
            Self::NotInitialized => f.write_str("The Classic layout has not yet been captured"),
            Self::StaleRevision { expected, actual } => write!(
                f,
                "Layout revision changed: expected {expected}, actual {actual}"
            ),
            Self::ReadOnlyClassic => f.write_str("The captured Classic layout is read-only"),
            Self::NotFound(id) => write!(f, "Layout entry not found: {id}"),
            Self::Duplicate(id) => write!(f, "Duplicate layout entry: {id}"),
        }
    }
}

impl std::error::Error for LayoutError {}

fn validate_id(id: &str) -> Result<(), LayoutError> {
    if id.trim().is_empty() || id.len() > 256 || id.chars().any(char::is_control) {
        return Err(LayoutError::Invalid("empty or invalid identifier".into()));
    }
    Ok(())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct LayoutRect {
    pub x: i32,
    pub y: i32,
    pub w: i32,
    pub h: i32,
}

impl LayoutRect {
    fn validate(&self) -> Result<(), LayoutError> {
        if self.w <= 0
            || self.h <= 0
            || self.w > MAX_EXTENT
            || self.h > MAX_EXTENT
            || self.x.checked_add(self.w).is_none()
            || self.y.checked_add(self.h).is_none()
        {
            return Err(LayoutError::Invalid(
                "non-positive or overflowing rectangle".into(),
            ));
        }
        Ok(())
    }

    /// Snap coordinates to a logical-pixel grid, using the monitor-local origin.
    /// The caller retains ownership of monitor work-area clamping and DPI conversion.
    pub fn snapped(self, step: u32) -> Result<Self, LayoutError> {
        self.validate()?;
        if step == 0 || step > 256 {
            return Err(LayoutError::Invalid(
                "grid snap must be 1–256 logical pixels".into(),
            ));
        }
        let snap = |value: i32| -> i32 {
            let step = i64::from(step);
            let value = i64::from(value);
            let rounded = if value >= 0 {
                (value + step / 2) / step * step
            } else {
                -((-value + step / 2) / step * step)
            };
            rounded.clamp(i64::from(i32::MIN), i64::from(i32::MAX)) as i32
        };
        let snapped = Self {
            x: snap(self.x),
            y: snap(self.y),
            ..self
        };
        snapped.validate()?;
        Ok(snapped)
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayoutInstance {
    pub instance_id: String,
    pub component: String,
    #[serde(default)]
    pub enabled: bool,
    #[serde(default)]
    pub pinned: bool,
    pub rect: LayoutRect,
    #[serde(default)]
    pub z_order: i32,
    #[serde(default)]
    pub settings: Extra,
    #[serde(default, flatten)]
    pub extension: Extra,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Grid {
    pub columns: u32,
    pub rows: u32,
    pub snap: u32,
    pub margin: u32,
    #[serde(default, flatten)]
    pub extension: Extra,
}

impl Default for Grid {
    fn default() -> Self {
        Self {
            columns: 12,
            rows: 8,
            snap: 8,
            margin: 16,
            extension: Extra::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Zone {
    pub id: String,
    pub monitors: Vec<String>,
    #[serde(default)]
    pub grid: Grid,
    #[serde(default)]
    pub items: Vec<LayoutInstance>,
    #[serde(default, flatten)]
    pub extension: Extra,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Layout {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub builtin: bool,
    #[serde(default)]
    pub locked: bool,
    pub zones: Vec<Zone>,
    #[serde(default, flatten)]
    pub extension: Extra,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayoutDocument {
    pub version: u32,
    #[serde(default)]
    pub revision: u64,
    pub active_layout_id: String,
    pub layouts: Vec<Layout>,
    #[serde(default)]
    pub components: BTreeMap<String, Value>,
    #[serde(default, flatten)]
    pub extension: Extra,
}

impl LayoutDocument {
    /// The caller supplies an exact Classic capture from the existing desktop.
    /// No coordinates or enabled native replacements are guessed by the engine.
    /// Capturing does not itself write or activate anything in the old UI.
    pub fn from_classic(mut classic: Layout) -> Result<Self, LayoutError> {
        classic.id = CLASSIC_ID.into();
        classic.builtin = true;
        classic.locked = true;
        let document = Self {
            version: LAYOUT_VERSION,
            revision: 0,
            active_layout_id: CLASSIC_ID.into(),
            layouts: vec![classic],
            components: BTreeMap::new(),
            extension: Extra::new(),
        };
        document.validate()?;
        Ok(document)
    }

    pub fn decode(bytes: &[u8]) -> Result<Self, LayoutError> {
        if bytes.len() as u64 > MAX_LAYOUT_BYTES {
            return Err(LayoutError::TooLarge);
        }
        let raw: Value =
            serde_json::from_slice(bytes).map_err(|e| LayoutError::Json(e.to_string()))?;
        if let Some(version) = raw.get("version").and_then(Value::as_u64)
            && version != u64::from(LAYOUT_VERSION)
        {
            return Err(LayoutError::UnsupportedVersion(
                version.min(u64::from(u32::MAX)) as u32,
            ));
        }
        let document: Self =
            serde_json::from_value(raw).map_err(|e| LayoutError::Json(e.to_string()))?;
        document.validate()?;
        Ok(document)
    }

    /// Reading is explicit and has no upgrade side effect. Unknown future
    /// versions and malformed data are rejected rather than overwritten.
    pub fn load(path: &Path) -> Result<Self, LayoutError> {
        let meta = match fs::metadata(path) {
            Ok(meta) => meta,
            Err(err) if err.kind() == io::ErrorKind::NotFound => {
                return Err(LayoutError::NotInitialized);
            }
            Err(err) => return Err(LayoutError::Io(err.to_string())),
        };
        if meta.len() > MAX_LAYOUT_BYTES {
            return Err(LayoutError::TooLarge);
        }
        use std::io::Read;
        let file = fs::File::open(path).map_err(|e| LayoutError::Io(e.to_string()))?;
        let mut bytes = Vec::with_capacity(meta.len() as usize);
        file.take(MAX_LAYOUT_BYTES + 1)
            .read_to_end(&mut bytes)
            .map_err(|e| LayoutError::Io(e.to_string()))?;
        Self::decode(&bytes)
    }

    pub fn encode(&self) -> Result<Vec<u8>, LayoutError> {
        self.validate()?;
        let bytes =
            serde_json::to_vec_pretty(self).map_err(|e| LayoutError::Json(e.to_string()))?;
        if bytes.len() as u64 > MAX_LAYOUT_BYTES {
            return Err(LayoutError::TooLarge);
        }
        Ok(bytes)
    }

    pub fn validate(&self) -> Result<(), LayoutError> {
        if self.version != LAYOUT_VERSION {
            return Err(LayoutError::UnsupportedVersion(self.version));
        }
        if self.layouts.is_empty() || self.layouts.len() > MAX_LAYOUTS {
            return Err(LayoutError::Invalid("layout count".into()));
        }
        validate_id(&self.active_layout_id)?;
        let mut layout_ids = HashSet::new();
        for layout in &self.layouts {
            validate_id(&layout.id)?;
            validate_id(&layout.name)?;
            if !layout_ids.insert(layout.id.as_str()) {
                return Err(LayoutError::Duplicate(layout.id.clone()));
            }
            if layout.id == CLASSIC_ID
                && (!layout.builtin || !layout.locked || layout.zones.is_empty())
            {
                return Err(LayoutError::Invalid(
                    "Classic must be captured, builtin and locked".into(),
                ));
            }
            if layout.id != CLASSIC_ID && layout.builtin {
                return Err(LayoutError::Invalid("unexpected builtin layout".into()));
            }
            if layout.zones.len() > MAX_ZONES {
                return Err(LayoutError::Invalid("too many zones".into()));
            }
            let mut zone_ids = HashSet::new();
            let mut instance_ids = HashSet::new();
            for zone in &layout.zones {
                validate_id(&zone.id)?;
                if !zone_ids.insert(zone.id.as_str()) {
                    return Err(LayoutError::Duplicate(zone.id.clone()));
                }
                if zone.monitors.is_empty()
                    || zone.monitors.len() > MAX_ZONES
                    || zone.grid.columns == 0
                    || zone.grid.columns > 256
                    || zone.grid.rows == 0
                    || zone.grid.rows > 256
                    || zone.grid.snap == 0
                    || zone.grid.snap > 256
                    || zone.grid.margin > 4096
                {
                    return Err(LayoutError::Invalid(
                        "invalid monitor selection or grid".into(),
                    ));
                }
                for monitor in &zone.monitors {
                    validate_id(monitor)?;
                }
                for item in &zone.items {
                    validate_id(&item.instance_id)?;
                    validate_id(&item.component)?;
                    item.rect.validate()?;
                    if !instance_ids.insert(item.instance_id.as_str()) {
                        return Err(LayoutError::Duplicate(item.instance_id.clone()));
                    }
                    if instance_ids.len() > MAX_ITEMS {
                        return Err(LayoutError::Invalid("too many widget instances".into()));
                    }
                    // Unknown component identifiers and settings are intentionally retained.
                }
            }
        }
        if !layout_ids.contains(CLASSIC_ID) || !layout_ids.contains(self.active_layout_id.as_str())
        {
            return Err(LayoutError::Invalid(
                "Classic or active layout missing".into(),
            ));
        }
        Ok(())
    }

    pub fn active(&self) -> Result<&Layout, LayoutError> {
        self.layouts
            .iter()
            .find(|layout| layout.id == self.active_layout_id)
            .ok_or_else(|| LayoutError::NotFound(self.active_layout_id.clone()))
    }

    pub fn select(&mut self, id: &str) -> Result<(), LayoutError> {
        if !self.layouts.iter().any(|layout| layout.id == id) {
            return Err(LayoutError::NotFound(id.into()));
        }
        self.active_layout_id = id.into();
        Ok(())
    }

    /// Restore the captured default by selection only. Personal layouts remain
    /// intact and the caller explicitly applies the layout to its own renderer.
    pub fn restore_classic(&mut self) -> Result<(), LayoutError> {
        self.select(CLASSIC_ID)
    }

    pub fn clone_layout(
        &mut self,
        source: &str,
        id: String,
        name: String,
    ) -> Result<(), LayoutError> {
        validate_id(&id)?;
        validate_id(&name)?;
        if self.layouts.len() >= MAX_LAYOUTS {
            return Err(LayoutError::Invalid("layout count".into()));
        }
        if self.layouts.iter().any(|layout| layout.id == id) {
            return Err(LayoutError::Duplicate(id));
        }
        let mut layout = self
            .layouts
            .iter()
            .find(|layout| layout.id == source)
            .ok_or_else(|| LayoutError::NotFound(source.into()))?
            .clone();
        layout.id = id;
        layout.name = name;
        layout.builtin = false;
        layout.locked = false;
        self.layouts.push(layout);
        Ok(())
    }

    pub fn import_layout(&mut self, mut layout: Layout) -> Result<(), LayoutError> {
        if layout.id == CLASSIC_ID || layout.builtin {
            return Err(LayoutError::ReadOnlyClassic);
        }
        if self.layouts.iter().any(|item| item.id == layout.id) {
            return Err(LayoutError::Duplicate(layout.id));
        }
        // Import is a layout edit, not activation. Unknown settings and
        // component identifiers survive, but the native host must explicitly
        // enable an available component after the user reviews the import.
        for zone in &mut layout.zones {
            for item in &mut zone.items {
                item.enabled = false;
            }
        }
        let mut candidate = self.clone();
        candidate.layouts.push(layout);
        candidate.validate()?;
        *self = candidate;
        Ok(())
    }

    #[cfg(test)]
    pub fn export_layout(&self, id: &str) -> Result<Vec<u8>, LayoutError> {
        let layout = self
            .layouts
            .iter()
            .find(|layout| layout.id == id)
            .ok_or_else(|| LayoutError::NotFound(id.into()))?;
        let bytes =
            serde_json::to_vec_pretty(layout).map_err(|e| LayoutError::Json(e.to_string()))?;
        if bytes.len() as u64 > MAX_LAYOUT_BYTES {
            return Err(LayoutError::TooLarge);
        }
        Ok(bytes)
    }

    #[cfg(test)]
    pub fn parse_import(bytes: &[u8]) -> Result<Layout, LayoutError> {
        if bytes.len() as u64 > MAX_LAYOUT_BYTES {
            return Err(LayoutError::TooLarge);
        }
        serde_json::from_slice(bytes).map_err(|e| LayoutError::Json(e.to_string()))
    }
    pub fn set_layout_locked(&mut self, id: &str, locked: bool) -> Result<(), LayoutError> {
        if id == CLASSIC_ID {
            return Err(LayoutError::ReadOnlyClassic);
        }
        let layout = self
            .layouts
            .iter_mut()
            .find(|layout| layout.id == id)
            .ok_or_else(|| LayoutError::NotFound(id.into()))?;
        layout.locked = locked;
        Ok(())
    }

    pub fn delete_layout(&mut self, id: &str) -> Result<(), LayoutError> {
        if id == CLASSIC_ID {
            return Err(LayoutError::ReadOnlyClassic);
        }
        let index = self
            .layouts
            .iter()
            .position(|layout| layout.id == id)
            .ok_or_else(|| LayoutError::NotFound(id.into()))?;
        if self.layouts[index].locked {
            return Err(LayoutError::Invalid("layout is locked".into()));
        }
        self.layouts.remove(index);
        if self.active_layout_id == id {
            self.active_layout_id = CLASSIC_ID.into();
        }
        Ok(())
    }
    pub fn edit_layout(
        &mut self,
        id: &str,
        edit: impl FnOnce(&mut Layout) -> Result<(), LayoutError>,
    ) -> Result<(), LayoutError> {
        if id == CLASSIC_ID {
            return Err(LayoutError::ReadOnlyClassic);
        }
        let mut candidate = self.clone();
        let layout = candidate
            .layouts
            .iter_mut()
            .find(|layout| layout.id == id)
            .ok_or_else(|| LayoutError::NotFound(id.into()))?;
        if layout.locked {
            return Err(LayoutError::Invalid("layout is locked".into()));
        }
        edit(layout)?;
        if layout.id != id || layout.builtin {
            return Err(LayoutError::Invalid(
                "identity cannot be changed by an edit".into(),
            ));
        }
        candidate.validate()?;
        *self = candidate;
        Ok(())
    }

    /// Transactional persistence. The production caller injects the existing
    /// atomic writer (crate::utils::atomic_write_file); no duplicate file
    /// replacement implementation or extra background task is introduced here.
    pub fn transaction(
        &mut self,
        path: &Path,
        edit: impl FnOnce(&mut Self) -> Result<(), LayoutError>,
        atomic_write: impl FnOnce(&Path, &[u8]) -> Result<(), LayoutError>,
    ) -> Result<bool, LayoutError> {
        let mut candidate = self.clone();
        edit(&mut candidate)?;
        candidate.revision = self.revision;
        if candidate == *self {
            return Ok(false);
        }
        // Do not permit bypassing the readonly Classic boundary via a generic edit.
        if candidate
            .layouts
            .iter()
            .find(|layout| layout.id == CLASSIC_ID)
            != self.layouts.iter().find(|layout| layout.id == CLASSIC_ID)
        {
            return Err(LayoutError::ReadOnlyClassic);
        }
        candidate.revision = candidate
            .revision
            .checked_add(1)
            .ok_or_else(|| LayoutError::Invalid("layout revision exhausted".into()))?;
        let content = candidate.encode()?;
        atomic_write(path, &content)?;
        *self = candidate;
        Ok(true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixture() -> LayoutDocument {
        let item = LayoutInstance {
            instance_id: "real-id".into(),
            component: "@local/fliex-clock".into(),
            enabled: true,
            pinned: false,
            rect: LayoutRect {
                x: -120,
                y: 10,
                w: 300,
                h: 120,
            },
            z_order: 0,
            settings: Extra::new(),
            extension: Extra::new(),
        };
        let zone = Zone {
            id: "desktop".into(),
            monitors: vec!["DISPLAY2".into()],
            grid: Grid::default(),
            items: vec![item],
            extension: Extra::new(),
        };
        let layout = Layout {
            id: "captured".into(),
            name: "Classic".into(),
            builtin: false,
            locked: false,
            zones: vec![zone],
            extension: Extra::new(),
        };
        LayoutDocument::from_classic(layout).unwrap()
    }

    #[test]
    fn classic_is_immutable_and_restore_preserves_personal_changes() {
        let mut doc = fixture();
        assert_eq!(doc.active().unwrap().zones[0].items[0].rect.x, -120);
        assert_eq!(
            doc.edit_layout(CLASSIC_ID, |_| Ok(())),
            Err(LayoutError::ReadOnlyClassic)
        );
        doc.clone_layout(CLASSIC_ID, "personal".into(), "Personal".into())
            .unwrap();
        doc.edit_layout("personal", |layout| {
            layout.zones[0].items[0].rect.x = 80;
            Ok(())
        })
        .unwrap();
        doc.select("personal").unwrap();
        assert_eq!(doc.active().unwrap().zones[0].items[0].rect.x, 80);
        doc.restore_classic().unwrap();
        assert_eq!(doc.active().unwrap().zones[0].items[0].rect.x, -120);
        assert_eq!(doc.layouts.len(), 2);
    }

    #[test]
    fn round_trip_preserves_unknown_widgets_config_and_fields_without_guessing() {
        let mut raw: Value = serde_json::from_slice(&fixture().encode().unwrap()).unwrap();
        raw["futureField"] = serde_json::json!({"x":1});
        raw["layouts"][0]["zones"][0]["items"][0]["component"] =
            serde_json::json!("@custom/unknown");
        raw["layouts"][0]["zones"][0]["items"][0]["futureFlag"] = serde_json::json!(true);
        let decoded = LayoutDocument::decode(&serde_json::to_vec(&raw).unwrap()).unwrap();
        let saved: Value = serde_json::from_slice(&decoded.encode().unwrap()).unwrap();
        assert_eq!(saved, raw);
        assert!(decoded.components.is_empty());
    }

    #[test]
    fn unknown_versions_duplicate_ids_and_invalid_geometry_are_rejected() {
        let mut doc = fixture();
        doc.version = 9;
        assert_eq!(doc.validate(), Err(LayoutError::UnsupportedVersion(9)));
        doc.version = LAYOUT_VERSION;
        let duplicate = doc.layouts[0].zones[0].items[0].clone();
        doc.layouts[0].zones[0].items.push(duplicate);
        assert!(matches!(doc.validate(), Err(LayoutError::Duplicate(_))));
        doc.layouts[0].zones[0].items.pop();
        doc.layouts[0].zones[0].items[0].rect.w = 0;
        assert!(matches!(doc.validate(), Err(LayoutError::Invalid(_))));
    }

    #[test]
    fn transaction_rolls_back_on_write_error_and_preserves_classic() {
        let mut doc = fixture();
        let original = doc.clone();
        let path = Path::new("fixture-layouts.json");
        let result = doc.transaction(
            path,
            |candidate| candidate.clone_layout(CLASSIC_ID, "my".into(), "My".into()),
            |_, _| Err(LayoutError::Io("injected write failure".into())),
        );
        assert!(result.is_err());
        assert_eq!(doc, original);
        assert_eq!(
            doc.transaction(path, |_| Ok(()), |_, _| panic!("unnecessary write")),
            Ok(false)
        );
        assert_eq!(
            doc.transaction(
                path,
                |candidate| {
                    candidate.layouts[0].name = "changed".into();
                    Ok(())
                },
                |_, _| panic!("Classic must never be overwritten")
            ),
            Err(LayoutError::ReadOnlyClassic)
        );
        assert!(
            doc.transaction(
                path,
                |candidate| { candidate.clone_layout(CLASSIC_ID, "my".into(), "My".into()) },
                |_, bytes| {
                    assert_eq!(LayoutDocument::decode(bytes).unwrap().layouts.len(), 2);
                    Ok(())
                }
            )
            .unwrap()
        );
        assert_eq!(doc.layouts.len(), 2);
    }

    #[test]
    fn actual_file_roundtrip_and_import_never_activate_widgets() {
        let mut doc = fixture();
        doc.clone_layout(CLASSIC_ID, "personal".into(), "Personal".into())
            .unwrap();
        let mut imported =
            LayoutDocument::parse_import(&doc.export_layout("personal").unwrap()).unwrap();
        imported.id = "imported".into();
        imported.zones[0].items[0].component = "@future/unknown".into();
        doc.import_layout(imported).unwrap();
        assert!(!doc.layouts.last().unwrap().zones[0].items[0].enabled);
        assert_eq!(doc.active_layout_id, CLASSIC_ID);
        let directory =
            std::env::temp_dir().join(format!("aevora-layout-test-{}", std::process::id()));
        fs::create_dir_all(&directory).unwrap();
        let path = directory.join("layouts.json");
        let expected = doc.revision + 1;
        doc.transaction(
            &path,
            |candidate| candidate.select("personal"),
            |path, content| {
                let staging = path.with_extension("stage");
                fs::write(&staging, content).map_err(|e| LayoutError::Io(e.to_string()))?;
                fs::rename(staging, path).map_err(|e| LayoutError::Io(e.to_string()))
            },
        )
        .unwrap();
        let reloaded = LayoutDocument::load(&path).unwrap();
        assert_eq!(reloaded, doc);
        assert_eq!(reloaded.revision, expected);
        fs::remove_file(&path).unwrap();
        fs::remove_dir(directory).unwrap();
    }
    #[test]
    fn snapped_positions_support_negative_monitor_coordinates_and_reject_overflow() {
        let rect = LayoutRect {
            x: -13,
            y: 13,
            w: 100,
            h: 100,
        }
        .snapped(8)
        .unwrap();
        assert_eq!((rect.x, rect.y), (-16, 16));
        assert!(rect.snapped(0).is_err());
        assert!(
            LayoutRect {
                x: i32::MAX,
                y: 0,
                w: 10,
                h: 10
            }
            .snapped(8)
            .is_err()
        );
    }
}
