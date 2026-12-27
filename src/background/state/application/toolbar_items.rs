use std::{collections::HashSet, sync::LazyLock};

use seelen_core::{
    resource::WidgetId,
    state::{ToolbarItem, ToolbarItem2, ToolbarState},
};

use crate::{
    error::{Result, ResultLogExt},
    utils::{atomic_write_file, constants::SEELEN_COMMON, lock_free::TracedMutex},
};

pub static TOOLBAR_ITEMS_MANAGER: LazyLock<ToolbarItemsManager> = LazyLock::new(|| {
    let manager = ToolbarItemsManager {
        items: TracedMutex::new(ToolbarState::default()),
    };
    manager.load().log_error();
    manager
});

pub struct ToolbarItemsManager {
    items: TracedMutex<ToolbarState>,
}

impl ToolbarItemsManager {
    pub fn get(&self) -> ToolbarState {
        self.items.lock().clone()
    }

    pub fn write(&self, mut items: ToolbarState) -> Result<()> {
        items.sanitize();
        self.update(|current| {
            *current = items;
            Ok(())
        })
    }

    pub(crate) fn update<T>(&self, edit: impl FnOnce(&mut ToolbarState) -> Result<T>) -> Result<T> {
        let path = SEELEN_COMMON
            .widget_data_dir(&WidgetId::known_toolbar())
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
            if serde_yaml::from_slice::<ToolbarState >(&old).is_ok() {
                atomic_write_file(&path.with_extension("yml.last-good"), &old)?;
            }
        }
        atomic_write_file(&path, next.as_bytes())?;
        *guard = items;
        Ok(result)
    }

    pub fn load(&self) -> Result<()> {
        let path = SEELEN_COMMON
            .widget_data_dir(&WidgetId::known_toolbar())
            .join("state.yml");

        let items = if path.exists() {
            let mut items: ToolbarState = match serde_yaml::from_slice(&std::fs::read(&path)?) {
                Ok(value) => value,
                Err(err) => {
                    log::warn!("Invalid toolbar or dock file, trying last good copy: {err}");
                    serde_yaml::from_slice(&std::fs::read(path.with_extension("yml.last-good"))?)?
                }
            };
            items.sanitize();
            items
        } else {
            let mut items = initial_items();
            items.sanitize();
            atomic_write_file(&path, serde_yaml::to_string(&items)?.as_bytes())?;
            items
        };

        *self.items.lock() = items;
        Ok(())
    }
}

fn initial_items() -> ToolbarState {
    ToolbarState {
        left: vec![
            ToolbarItem2::Plugin("@seelen/tb-user-menu".into()),
            ToolbarItem2::Inline(Box::new(ToolbarItem {
                template: "return \"|\"".into(),
                ..Default::default()
            })),
            ToolbarItem2::Plugin("@default/focused-app".into()),
            ToolbarItem2::Inline(Box::new(ToolbarItem {
                scopes: HashSet::from(["FocusedApp".to_owned()]),
                template: "return focusedApp.title ? \"-\" : \"\"".into(),
                ..Default::default()
            })),
            ToolbarItem2::Plugin("@default/focused-app-title".into()),
        ],
        center: vec![ToolbarItem2::Plugin("@seelen/tb-calendar-popup".into())],
        right: vec![
            ToolbarItem2::Plugin("@seelen/tb-system-tray".into()),
            ToolbarItem2::Plugin("@seelen/tb-keyboard-selector".into()),
            ToolbarItem2::Plugin("@seelen/tb-bluetooth-popup".into()),
            ToolbarItem2::Plugin("@seelen/tb-network-popup".into()),
            ToolbarItem2::Plugin("@seelen/tb-media-popup".into()),
            ToolbarItem2::Plugin("@default/power".into()),
            ToolbarItem2::Plugin("@seelen/tb-notifications".into()),
            ToolbarItem2::Plugin("@seelen/tb-quick-settings".into()),
        ],
        ..Default::default()
    }
}
