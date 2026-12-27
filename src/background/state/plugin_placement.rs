use seelen_core::{
    handlers::SeelenEvent,
    resource::{PluginId, WidgetId},
    state::{
        ToolbarItem2, ToolbarState, WegItem, WegItems,
        value::{KnownPlugin, PluginValue},
    },
};
use tauri::WebviewWindow;
use uuid::Uuid;

use super::{TOOLBAR_ITEMS_MANAGER, WEG_ITEMS_MANAGER};
use crate::{
    app::emit_to_webviews,
    error::Result,
    resources::RESOURCES,
    widgets::permissions::{WidgetPerm, request_widget_permission},
};

// Only touch references to this plugin. In particular a placement change must not
// re-sanitize temporarily unavailable pins or serialize data supplied by Settings.
fn place<T>(
    mut groups: [&mut Vec<T>; 3],
    placement: Option<&str>,
    matches: impl Fn(&T) -> bool,
    create: impl FnOnce() -> T,
) -> Result<Option<usize>> {
    let destination = match placement {
        None => None,
        Some("left") => Some(0),
        Some("center") => Some(1),
        Some("right") => Some(2),
        _ => return Err("Invalid plugin placement".into()),
    };
    let mut found = None;
    let mut kept = false;
    for (index, group) in groups.iter_mut().enumerate() {
        let mut i = 0;
        while i < group.len() {
            if !matches(&group[i]) {
                i += 1;
            } else if destination == Some(index) && !kept {
                kept = true;
                found = Some(i);
                i += 1;
            } else {
                group.remove(i);
            }
        }
    }
    if let Some(index) = destination.filter(|_| !kept) {
        found = Some(groups[index].len());
        groups[index].push(create());
    }
    Ok(found)
}

fn toolbar(items: &mut ToolbarState, id: &PluginId, placement: Option<&str>) -> Result<()> {
    if placement.is_some()
        && items
            .left
            .iter()
            .chain(&items.center)
            .chain(&items.right)
            .any(|item| matches!(item, ToolbarItem2::Inline(inline) if inline.id == id.as_str()))
    {
        return Err("An inline toolbar item already uses this ID".into());
    }
    place(
        [&mut items.left, &mut items.center, &mut items.right],
        placement,
        |item| matches!(item, ToolbarItem2::Plugin(plugin) if plugin == id),
        || ToolbarItem2::Plugin(id.clone()),
    )?;
    Ok(())
}

fn dock(items: &mut WegItems, id: &PluginId, placement: Option<&str>) -> Result<Option<String>> {
    let existing = items
        .left
        .iter()
        .chain(&items.center)
        .chain(&items.right)
        .find(|item| matches!(item, WegItem::Plugin { plugin, .. } if plugin == id))
        .map(|item| *item.id());
    let index = place(
        [&mut items.left, &mut items.center, &mut items.right],
        placement,
        |item| matches!(item, WegItem::Plugin { plugin, .. } if plugin == id),
        || WegItem::Plugin {
            id: existing.unwrap_or_else(Uuid::new_v4),
            plugin: id.clone(),
        },
    )?;
    Ok(index.map(|i| {
        let group = match placement {
            Some("left") => &items.left,
            Some("center") => &items.center,
            _ => &items.right,
        };
        group[i].id().to_string()
    }))
}

impl crate::tauri_handlers::Handlers {
    pub fn state_set_plugin_placement(
        webview: WebviewWindow,
        id: PluginId,
        placement: Option<String>,
    ) -> Result<()> {
        request_widget_permission(&webview, WidgetPerm::ModifyConfiguration)?;
        let resource = RESOURCES
            .plugins
            .read_sync(&id, |_, plugin| plugin.clone())
            .ok_or("Plugin is no longer installed")?;
        let PluginValue::Known(plugin) = &resource.plugin else {
            return Err("This plugin is managed by its host".into());
        };
        let (host, key) = match plugin.as_ref() {
            KnownPlugin::FacyToolbar(_) => {
                TOOLBAR_ITEMS_MANAGER.update(|items| toolbar(items, &id, placement.as_deref()))?;
                (WidgetId::known_toolbar(), None)
            }
            KnownPlugin::Weg(_) => {
                let key =
                    WEG_ITEMS_MANAGER.update(|items| dock(items, &id, placement.as_deref()))?;
                (WidgetId::known_weg(), key)
            }
            KnownPlugin::WManager(_) => return Err("Select the window layout in settings".into()),
        };
        emit_to_webviews(
            SeelenEvent::PluginPlacementChanged,
            (host, id, placement, key),
        );
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dock_moves_keep_identity_pins_media_and_order() {
        let id = PluginId::from("@default/weg-start-menu");
        let mut items = WegItems {
            is_reorder_disabled: true,
            center: vec![
                WegItem::Media { id: Uuid::new_v4() },
                WegItem::AppOrFile(Default::default()),
            ],
            ..Default::default()
        };
        let original = serde_json::to_string(&items).unwrap();
        let uuid = dock(&mut items, &id, Some("left")).unwrap().unwrap();
        assert_eq!(dock(&mut items, &id, Some("center")).unwrap(), Some(uuid));
        dock(&mut items, &id, Some("center")).unwrap();
        assert!(items.left.is_empty());
        assert_eq!(items.center.len(), 3);
        assert!(dock(&mut items, &id, Some("middle")).is_err());
        dock(&mut items, &id, None).unwrap();
        assert_eq!(serde_json::to_string(&items).unwrap(), original);
    }

    #[test]
    fn toolbar_moves_keep_inline_items_and_other_plugins() {
        let id = PluginId::from("@aevora/display-status");
        let mut items = ToolbarState {
            right: vec![
                ToolbarItem2::Inline(Default::default()),
                ToolbarItem2::Plugin("@default/power".into()),
            ],
            ..Default::default()
        };
        let original = serde_json::to_string(&items).unwrap();
        toolbar(&mut items, &id, Some("center")).unwrap();
        toolbar(&mut items, &id, Some("right")).unwrap();
        assert_eq!(items.right.len(), 3);
        assert!(items.center.is_empty());
        toolbar(&mut items, &id, None).unwrap();
        assert_eq!(serde_json::to_string(&items).unwrap(), original);
    }
}
