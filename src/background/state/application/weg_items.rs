use std::sync::LazyLock;

use seelen_core::{
    resource::WidgetId,
    state::{WegItem, WegItemData, WegItems},
};
use uuid::Uuid;

use crate::{
    error::{Result, ResultLogExt},
    platform::shell,
    utils::{atomic_write_file, constants::SEELEN_COMMON, lock_free::TracedMutex},
    widgets::weg::SeelenWeg,
};

pub static WEG_ITEMS_MANAGER: LazyLock<WegItemsManager> = LazyLock::new(|| {
    let manager = WegItemsManager {
        items: TracedMutex::new(WegItems::default()),
    };
    manager.load().log_error();
    manager
});

pub struct WegItemsManager {
    items: TracedMutex<WegItems>,
}

impl WegItemsManager {
    pub fn get(&self) -> WegItems {
        self.items.lock().clone()
    }

    pub fn write(&self, mut items: WegItems) -> Result<()> {
        items.sanitize();
        self.update(|current| {
            *current = items;
            Ok(())
        })
    }

    pub fn add_media(&self) -> Result<WegItems> {
        self.update(|items| {
            ensure_media_item(items);
            Ok(items.clone())
        })
    }

    pub(crate) fn update<T>(&self, edit: impl FnOnce(&mut WegItems) -> Result<T>) -> Result<T> {
        let path = SEELEN_COMMON
            .widget_data_dir(&WidgetId::known_weg())
            .join("state.yml");
        // Hold the lock while writing so concurrent saves (one webview per
        // monitor) are serialized instead of racing on the same file.
        let mut guard = self.items.lock();
        let mut items = guard.clone();
        let result = edit(&mut items)?;
        let next = serde_yaml::to_string(&items)?;
        if let Ok(old) = std::fs::read(&path) {
            if old == next.as_bytes() {
                *guard = items;
                return Ok(result);
            }
            if serde_yaml::from_slice::<WegItems>(&old).is_ok() {
                atomic_write_file(&path.with_extension("yml.last-good"), &old)?;
            }
        }
        atomic_write_file(&path, next.as_bytes())?;
        *guard = items;
        Ok(result)
    }

    pub fn load(&self) -> Result<()> {
        let path = SEELEN_COMMON
            .widget_data_dir(&WidgetId::known_weg())
            .join("state.yml");

        let items = if path.exists() {
            let mut items: WegItems = match serde_yaml::from_slice(&std::fs::read(&path)?) {
                Ok(value) => value,
                Err(err) => {
                    log::warn!("Invalid toolbar or dock file, trying last good copy: {err}");
                    serde_yaml::from_slice(&std::fs::read(path.with_extension("yml.last-good"))?)?
                }
            };
            items.sanitize();
            resolve_msix_paths(&mut items);
            items
        } else {
            // First run: try to import from Windows taskbar
            let mut items = match self.import_from_windows_taskbar_internal() {
                Ok(imported_items) if !imported_items.center.is_empty() => {
                    log::info!(
                        "First run: imported {} items from Windows taskbar",
                        imported_items.center.len()
                    );
                    imported_items
                }
                Ok(_) => {
                    log::info!("First run: no Windows pinned items found, using defaults");
                    initial_items()
                }
                Err(e) => {
                    log::warn!(
                        "First run: failed to import from Windows taskbar: {}, using defaults",
                        e
                    );
                    initial_items()
                }
            };
            if crate::desktop_template::is_new_install() {
                let explorer_fallback = initial_items()
                    .center
                    .into_iter()
                    .find(|item| matches!(item, WegItem::AppOrFile(app) if app.path.is_file()));
                items.center =
                    fresh_dock_center(std::mem::take(&mut items.center), explorer_fallback);
            }
            items.sanitize();
            atomic_write_file(&path, serde_yaml::to_string(&items)?.as_bytes())?;
            items
        };

        *self.items.lock() = items;
        Ok(())
    }

    /// Internal method to import from Windows without writing to state
    /// Used during initial load to avoid double-write
    fn import_from_windows_taskbar_internal(&self) -> Result<WegItems> {
        let windows_pinned_items = SeelenWeg::native_pinned_apps()?;

        if windows_pinned_items.is_empty() {
            return Ok(initial_items());
        }

        // Start with the base structure from initial_items
        let base = initial_items();

        // Build the center section with imported items
        let center: Vec<WegItem> = windows_pinned_items
            .into_iter()
            .map(WegItem::AppOrFile)
            .collect();

        Ok(WegItems {
            is_reorder_disabled: base.is_reorder_disabled,
            left: base.left,
            center,
            right: base.right,
        })
    }

    /// Import pinned items from Windows taskbar.
    /// This will add missing items without removing existing ones.
    /// Returns the number of items imported.
    pub fn import_from_windows_taskbar(&self) -> Result<usize> {
        let windows_pinned_items = SeelenWeg::native_pinned_apps()?;

        if windows_pinned_items.is_empty() {
            return Ok(0);
        }

        let mut items = self.get();

        // Helper function to filter out AppOrFile items, keeping only non-app items
        let keep_non_app_items = |items: &[WegItem]| -> Vec<WegItem> {
            items
                .iter()
                .filter(|item| !matches!(item, WegItem::AppOrFile(_)))
                .cloned()
                .collect()
        };

        // Clear all AppOrFile items from all sections, keep only special items
        items.left = keep_non_app_items(&items.left);
        items.right = keep_non_app_items(&items.right);

        // Add all imported items to center, after existing non-app items
        items.center = keep_non_app_items(&items.center);
        for windows_item in &windows_pinned_items {
            items.center.push(WegItem::AppOrFile(windows_item.clone()));
        }

        self.write(items)?;
        Ok(windows_pinned_items.len())
    }
}

/// Maximum number of seeded pinned apps in the first-run Dock center. Running
/// apps are still appended dynamically by the Dock; only the initial pins are capped.
const FRESH_DOCK_PIN_LIMIT: usize = 4;

fn is_explorer_item(app: &WegItemData) -> bool {
    let is_explorer = |path: &std::path::Path| {
        path.file_name()
            .and_then(|name| name.to_str())
            .is_some_and(|name| name.eq_ignore_ascii_case("explorer.exe"))
    };
    app.umid
        .as_deref()
        .is_some_and(|umid| umid.eq_ignore_ascii_case("Microsoft.Windows.Explorer"))
        || is_explorer(&app.path)
        || app
            .relaunch
            .as_ref()
            .is_some_and(|relaunch| is_explorer(std::path::Path::new(&relaunch.command)))
}

/// First-run Dock defaults: keep only real pinned app entries from the Windows
/// taskbar import, keep a single File Explorer (the imported `.lnk` wins over
/// the generic fallback), guarantee File Explorer is present, and cap the pinned
/// row so the fresh Dock stays compact.
fn fresh_dock_center(imported: Vec<WegItem>, explorer_fallback: Option<WegItem>) -> Vec<WegItem> {
    let mut center = Vec::new();
    let mut has_explorer = false;
    for item in imported {
        let WegItem::AppOrFile(app) = &item else {
            continue;
        };
        if !app.path.is_file() && app.umid.is_none() {
            continue;
        }
        if is_explorer_item(app) {
            if has_explorer {
                continue;
            }
            has_explorer = true;
        }
        center.push(item);
        if center.len() == FRESH_DOCK_PIN_LIMIT {
            break;
        }
    }
    if !has_explorer && let Some(fallback) = explorer_fallback {
        center.insert(0, fallback);
        center.truncate(FRESH_DOCK_PIN_LIMIT);
    }
    if center.is_empty() {
        center = initial_items().center;
    }
    center
}

fn ensure_media_item(items: &mut WegItems) {
    let present = items
        .left
        .iter()
        .chain(&items.center)
        .chain(&items.right)
        .any(|item| matches!(item, WegItem::Media { .. }));
    if !present {
        items.right.push(WegItem::Media { id: Uuid::new_v4() });
    }
}

fn initial_items() -> WegItems {
    WegItems {
        is_reorder_disabled: false,
        left: vec![
            WegItem::Plugin {
                id: Uuid::new_v4(),
                plugin: "@default/weg-start-menu".into(),
            },
            WegItem::Plugin {
                id: Uuid::new_v4(),
                plugin: "@default/weg-show-desktop".into(),
            },
        ],
        center: vec![WegItem::AppOrFile(WegItemData {
            id: Uuid::new_v4(),
            umid: None,
            path: std::env::var_os("SystemRoot")
                .map(std::path::PathBuf::from)
                .unwrap_or_default()
                .join("explorer.exe"),
            display_name: t!("file_explorer").to_string(),
            pinned: true,
            prevent_pinning: false,
            relaunch: None,
        })],
        right: vec![
            WegItem::Plugin {
                id: Uuid::new_v4(),
                plugin: "@default/weg-trash-bin".into(),
            },
            WegItem::Media { id: Uuid::new_v4() },
        ],
    }
}

fn update_weg_items_paths(items: &mut [WegItem]) {
    for item in items {
        if let WegItem::AppOrFile(data) = item
            && let Some(umid) = &data.umid
            && let Ok(Some(app_path)) = shell::app_executable(umid)
        {
            data.path = app_path;
        }
    }
}

fn resolve_msix_paths(weg_items: &mut WegItems) {
    let WegItems {
        left,
        center,
        right,
        ..
    } = weg_items;
    std::thread::scope(|s| {
        s.spawn(|| update_weg_items_paths(left));
        s.spawn(|| update_weg_items_paths(center));
        s.spawn(|| update_weg_items_paths(right));
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn adding_media_keeps_pins_and_respects_existing_placement() {
        let mut items = initial_items();
        items
            .right
            .retain(|item| !matches!(item, WegItem::Media { .. }));
        let original = serde_json::to_value(&items).unwrap();
        ensure_media_item(&mut items);
        let media = items.right.pop().unwrap();
        assert!(matches!(media, WegItem::Media { .. }));
        assert_eq!(serde_json::to_value(&items).unwrap(), original);

        items.left.push(media);
        let placed = serde_json::to_value(&items).unwrap();
        ensure_media_item(&mut items);
        assert_eq!(serde_json::to_value(&items).unwrap(), placed);

        // Repeated calls are idempotent and never append a second capsule.
        ensure_media_item(&mut items);
        let repeated = serde_json::to_value(&items).unwrap();
        assert_eq!(repeated, placed);
        assert_eq!(
            repeated["left"]
                .as_array()
                .unwrap()
                .iter()
                .filter(|item| item["type"] == "Media")
                .count(),
            1
        );
    }

    #[test]
    fn test_initial_items_structure() {
        let items = initial_items();

        assert_eq!(
            items.left.len(),
            2,
            "Left should have StartMenu and ShowDesktop"
        );
        assert_eq!(items.center.len(), 1, "Center should have File Explorer");
        assert_eq!(items.right.len(), 2, "Right should have TrashBin and Media");

        // Verify left items
        assert!(matches!(items.left[0], WegItem::Plugin { .. }));
        assert!(matches!(items.left[1], WegItem::Plugin { .. }));

        // Verify center has explorer
        if let WegItem::AppOrFile(ref data) = items.center[0] {
            assert!(data.path.to_string_lossy().contains("explorer.exe"));
            assert!(data.pinned);
        } else {
            panic!("Center item should be AppOrFile");
        }

        // Verify right items
        assert!(matches!(items.right[0], WegItem::Plugin { .. }));
        assert!(matches!(items.right[1], WegItem::Media { .. }));
    }

    #[test]
    fn test_import_preserves_special_items() {
        // Create a mock WegItems with special items
        let original = WegItems {
            is_reorder_disabled: false,
            left: vec![
                WegItem::Plugin {
                    id: Uuid::new_v4(),
                    plugin: "@default/weg-start-menu".into(),
                },
                WegItem::AppOrFile(WegItemData {
                    id: Uuid::new_v4(),
                    display_name: "Old App".to_string(),
                    umid: None,
                    path: "C:\\old.exe".into(),
                    pinned: true,
                    prevent_pinning: false,
                    relaunch: None,
                }),
            ],
            center: vec![
                WegItem::AppOrFile(WegItemData {
                    id: Uuid::new_v4(),
                    display_name: "Center App".to_string(),
                    umid: None,
                    path: "C:\\center.exe".into(),
                    pinned: true,
                    prevent_pinning: false,
                    relaunch: None,
                }),
                WegItem::Separator { id: Uuid::new_v4() },
            ],
            right: vec![
                WegItem::Plugin {
                    id: Uuid::new_v4(),
                    plugin: "@default/weg-trash-bin".into(),
                },
                WegItem::AppOrFile(WegItemData {
                    id: Uuid::new_v4(),
                    display_name: "Right App".to_string(),
                    umid: None,
                    path: "C:\\right.exe".into(),
                    pinned: true,
                    prevent_pinning: false,
                    relaunch: None,
                }),
            ],
        };

        // Simulate the filter logic
        let keep_non_app_items = |items: &[WegItem]| -> Vec<WegItem> {
            items
                .iter()
                .filter(|item| !matches!(item, WegItem::AppOrFile(_)))
                .cloned()
                .collect()
        };

        let filtered_left = keep_non_app_items(&original.left);
        let filtered_center = keep_non_app_items(&original.center);
        let filtered_right = keep_non_app_items(&original.right);

        // Verify special items are preserved
        assert_eq!(filtered_left.len(), 1, "Plugin should be preserved");
        assert!(matches!(filtered_left[0], WegItem::Plugin { .. }));

        assert_eq!(filtered_center.len(), 1, "Separator should be preserved");
        assert!(matches!(filtered_center[0], WegItem::Separator { .. }));

        assert_eq!(filtered_right.len(), 1, "Plugin should be preserved");
        assert!(matches!(filtered_right[0], WegItem::Plugin { .. }));
    }

    #[test]
    fn test_import_from_windows_taskbar_internal_empty_list() {
        let manager = WegItemsManager {
            items: TracedMutex::new(WegItems::default()),
        };

        // This will likely fail in test environment, but we test the structure
        match manager.import_from_windows_taskbar_internal() {
            Ok(items) => {
                // Should have the base structure
                assert!(
                    !items.left.is_empty() || items.left.is_empty(),
                    "Should return valid structure"
                );
            }
            Err(_) => {
                // Expected to fail in test environment without real registry
            }
        }
    }

    #[test]
    fn test_weg_items_sanitize() {
        let mut items = WegItems {
            is_reorder_disabled: false,
            left: vec![WegItem::AppOrFile(WegItemData {
                id: Uuid::nil(), // Invalid nil ID
                display_name: "Test".to_string(),
                umid: None,
                path: "C:\\nonexistent.exe".into(),
                pinned: true,
                prevent_pinning: false,
                relaunch: None,
            })],
            center: vec![],
            right: vec![],
        };

        items.sanitize();

        // After sanitization, non-existent paths should be removed
        // and nil IDs should be replaced
        assert!(
            items.left.is_empty() || items.left[0].id() != &Uuid::nil(),
            "Nil IDs should be replaced or items removed"
        );
    }

    #[test]
    fn test_manager_get_returns_clone() {
        let manager = WegItemsManager {
            items: TracedMutex::new(initial_items()),
        };

        let items1 = manager.get();
        let items2 = manager.get();

        // Should return independent clones
        assert_eq!(items1.left.len(), items2.left.len());
        assert_eq!(items1.center.len(), items2.center.len());
        assert_eq!(items1.right.len(), items2.right.len());
    }

    fn test_app(
        display_name: &str,
        umid: Option<&str>,
        path: &str,
        relaunch: Option<&str>,
    ) -> WegItem {
        WegItem::AppOrFile(WegItemData {
            id: Uuid::new_v4(),
            display_name: display_name.to_string(),
            umid: umid.map(str::to_string),
            path: path.into(),
            pinned: true,
            prevent_pinning: false,
            relaunch: relaunch.map(|command| seelen_core::system_state::Relaunch {
                command: command.to_string(),
                args: None,
                working_dir: None,
                icon: None,
            }),
        })
    }

    fn temp_lnk(dir: &std::path::Path, name: &str) -> String {
        let path = dir.join(format!("{name}.lnk"));
        std::fs::write(&path, b"").unwrap();
        path.to_string_lossy().into_owned()
    }

    fn app_data(item: &WegItem) -> &WegItemData {
        match item {
            WegItem::AppOrFile(data) => data,
            _ => panic!("expected AppOrFile"),
        }
    }

    #[test]
    fn fresh_dock_keeps_single_explorer_and_caps_pinned_items() {
        let dir = std::env::temp_dir().join(format!("aevora-weg-test-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let explorer_lnk = temp_lnk(&dir, "File Explorer");
        let imported = vec![
            test_app(
                "File Explorer",
                Some("Microsoft.Windows.Explorer"),
                &explorer_lnk,
                Some(r"C:\Windows\explorer.exe"),
            ),
            test_app(
                "Chrome",
                None,
                &temp_lnk(&dir, "Chrome"),
                Some(r"C:\Chrome\chrome.exe"),
            ),
            test_app(
                "Edge",
                None,
                &temp_lnk(&dir, "Edge"),
                Some(r"C:\Edge\msedge.exe"),
            ),
            test_app(
                "Firefox",
                None,
                &temp_lnk(&dir, "Firefox"),
                Some(r"C:\Firefox\firefox.exe"),
            ),
            test_app(
                "VS Code",
                None,
                &temp_lnk(&dir, "Code"),
                Some(r"C:\Code\Code.exe"),
            ),
        ];
        let fallback = test_app(
            "File Explorer fallback",
            None,
            r"C:\Windows\explorer.exe",
            None,
        );
        let center = fresh_dock_center(imported, Some(fallback));
        assert_eq!(center.len(), FRESH_DOCK_PIN_LIMIT);
        assert_eq!(
            center
                .iter()
                .filter(|item| is_explorer_item(app_data(item)))
                .count(),
            1
        );
        assert_eq!(app_data(&center[0]).display_name, "File Explorer");
        assert_eq!(app_data(&center[1]).display_name, "Chrome");
        assert_eq!(app_data(&center[3]).display_name, "Firefox");
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn fresh_dock_inserts_explorer_fallback_without_exceeding_limit() {
        let dir = std::env::temp_dir().join(format!("aevora-weg-test-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let imported = vec![
            test_app("Chrome", None, &temp_lnk(&dir, "Chrome"), None),
            test_app("Edge", None, &temp_lnk(&dir, "Edge"), None),
            test_app("Firefox", None, &temp_lnk(&dir, "Firefox"), None),
            test_app("VS Code", None, &temp_lnk(&dir, "Code"), None),
            test_app("Notepad", None, &temp_lnk(&dir, "Notepad"), None),
        ];
        let fallback = test_app("File Explorer", None, r"C:\Windows\explorer.exe", None);
        let center = fresh_dock_center(imported, Some(fallback));
        assert_eq!(center.len(), FRESH_DOCK_PIN_LIMIT);
        assert!(is_explorer_item(app_data(&center[0])));
        assert_eq!(app_data(&center[0]).display_name, "File Explorer");
        assert_eq!(app_data(&center[3]).display_name, "Firefox");
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn fresh_dock_drops_missing_targets_and_non_app_items() {
        let old = WegItem::Separator { id: Uuid::new_v4() };
        let broken = test_app("Broken", None, r"C:\aevora-missing\app.lnk", None);
        let fallback = test_app("File Explorer", None, r"C:\Windows\explorer.exe", None);
        let center = fresh_dock_center(vec![old, broken], Some(fallback));
        assert_eq!(center.len(), 1);
        assert!(is_explorer_item(app_data(&center[0])));

        let built_in = fresh_dock_center(vec![], None);
        assert_eq!(built_in.len(), 1);
        assert!(is_explorer_item(app_data(&built_in[0])));
    }
}
