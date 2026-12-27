use seelen_core::{
    resource::InternalResourceMetadata,
    state::{SettingsBackup, UniqueIconPackEntry, settings::FancyToolbarSettings},
};
use serde_json::{from_value, json, to_value};

#[test]
fn legacy_toolbar_delays_survive_yaml_to_json_conversion() {
    let toolbar: FancyToolbarSettings =
        serde_yaml::from_str("delay_to_show: 0\ndelay_to_hide: 1350\n").unwrap();
    let current = to_value(&toolbar).unwrap();
    assert_eq!(current["delayToShow"], 0);
    assert_eq!(current["delayToHide"], 1350);
    assert!(current.get("delay_to_hide").is_none());
    let restored = from_value::<FancyToolbarSettings>(current).unwrap();
    assert_eq!(restored.delay_to_hide, 1350);
}

#[test]
fn offset_backup_and_utc_metadata_compare_as_instants() {
    let backup: SettingsBackup = from_value(json!({
        "data": {},
        "updatedAt": "2026-12-27T00:15:00.000000100+08:00"
    }))
    .unwrap();
    let metadata: InternalResourceMetadata = from_value(json!({
        "writtenAt": "2026-12-26T16:15:00.000000100Z"
    }))
    .unwrap();
    assert_eq!(backup.updated_at, metadata.written_at);
    let newer: InternalResourceMetadata = from_value(json!({
        "writtenAt": "2026-12-26T16:15:00.000000200Z"
    }))
    .unwrap();
    assert!(newer.written_at > backup.updated_at);
    assert_eq!(
        to_value(InternalResourceMetadata::default()).unwrap()["writtenAt"],
        "1970-01-01T00:00:00Z"
    );
}

#[test]
fn icon_cache_keeps_subsecond_mtime_and_accepts_legacy_entries() {
    let old: UniqueIconPackEntry = from_value(json!({"path": "app.exe"})).unwrap();
    assert!(to_value(old).unwrap().get("sourceMtime").is_none());

    let entry: UniqueIconPackEntry = from_value(json!({
        "path": "app.exe",
        "sourceMtime": "2026-12-27T08:00:00.123456700+08:00"
    }))
    .unwrap();
    let encoded = to_value(&entry).unwrap();
    assert!(encoded["sourceMtime"].as_str().unwrap().ends_with('Z'));
    assert_eq!(from_value::<UniqueIconPackEntry>(encoded).unwrap(), entry);
    assert!(from_value::<UniqueIconPackEntry>(json!({"sourceMtime": "invalid"})).is_err());
}
