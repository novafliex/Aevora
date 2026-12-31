//! Transactional operations consumed by the settings/DIY controller.
//! Added by Fliex's Aevora project, 2026-12-21.
//! SPDX-License-Identifier: AGPL-3.0-or-later

use super::{
    LayoutDocument, LayoutError, LayoutInstance, LayoutRect, component_definition,
    native_component_available,
};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum LayoutOperation {
    Select {
        id: String,
    },
    RestoreClassic,
    CloneLayout {
        source: String,
        id: String,
        name: String,
    },
    SetLocked {
        id: String,
        locked: bool,
    },
    RenameLayout {
        id: String,
        name: String,
    },
    ImportLayout {
        layout: super::Layout,
    },
    DeleteLayout {
        id: String,
    },
    AddInstance {
        layout_id: String,
        zone_id: String,
        instance: LayoutInstance,
    },
    MoveInstance {
        layout_id: String,
        instance_id: String,
        rect: LayoutRect,
        snap: bool,
    },
    SetInstanceEnabled {
        layout_id: String,
        instance_id: String,
        enabled: bool,
    },
    RemoveInstance {
        layout_id: String,
        instance_id: String,
    },
    PinInstance {
        layout_id: String,
        instance_id: String,
        pinned: bool,
    },
    SetInstanceSettings {
        layout_id: String,
        instance_id: String,
        settings: serde_json::Map<String, serde_json::Value>,
    },
}

impl LayoutOperation {
    /// Availability is supplied by the actual host, separately from the
    /// static catalog. Unknown imported entries survive; new unimplemented
    /// native entries cannot be enabled.
    pub fn apply(
        self,
        document: &mut LayoutDocument,
        implemented_native: &[&str],
    ) -> Result<(), LayoutError> {
        match self {
            Self::Select { id } => document.select(&id),
            Self::RestoreClassic => document.restore_classic(),
            Self::CloneLayout { source, id, name } => document.clone_layout(&source, id, name),
            Self::SetLocked { id, locked } => document.set_layout_locked(&id, locked),
            Self::RenameLayout { id, name } => document.edit_layout(&id, |layout| {
                layout.name = name;
                Ok(())
            }),
            Self::ImportLayout { layout } => document.import_layout(layout),
            Self::DeleteLayout { id } => document.delete_layout(&id),
            Self::AddInstance {
                layout_id,
                zone_id,
                mut instance,
            } => {
                if component_definition(&instance.component).is_none() {
                    return Err(LayoutError::NotFound(instance.component));
                }
                // An add is independent from an enable operation. This avoids
                // opening an unrequested widget when a layout is imported/edited.
                instance.enabled = false;
                document.edit_layout(&layout_id, |layout| {
                    let zone = layout
                        .zones
                        .iter_mut()
                        .find(|zone| zone.id == zone_id)
                        .ok_or_else(|| LayoutError::NotFound(zone_id.clone()))?;
                    zone.items.push(instance);
                    Ok(())
                })
            }
            Self::MoveInstance {
                layout_id,
                instance_id,
                rect,
                snap,
            } => document.edit_layout(&layout_id, |layout| {
                let zone = layout
                    .zones
                    .iter_mut()
                    .find(|zone| {
                        zone.items
                            .iter()
                            .any(|entry| entry.instance_id == instance_id)
                    })
                    .ok_or_else(|| LayoutError::NotFound(instance_id.clone()))?;
                let item = zone
                    .items
                    .iter_mut()
                    .find(|entry| entry.instance_id == instance_id)
                    .ok_or_else(|| LayoutError::NotFound(instance_id.clone()))?;
                if item.pinned {
                    return Err(LayoutError::Invalid("widget position is pinned".into()));
                }
                item.rect = if snap {
                    rect.snapped(zone.grid.snap)?
                } else {
                    rect
                };
                Ok(())
            }),
            Self::SetInstanceEnabled {
                layout_id,
                instance_id,
                enabled,
            } => document.edit_layout(&layout_id, |layout| {
                let item = layout
                    .zones
                    .iter_mut()
                    .flat_map(|zone| &mut zone.items)
                    .find(|entry| entry.instance_id == instance_id)
                    .ok_or_else(|| LayoutError::NotFound(instance_id.clone()))?;
                if enabled && !native_component_available(&item.component, implemented_native) {
                    return Err(LayoutError::Invalid(
                        "component has no available native host".into(),
                    ));
                }
                item.enabled = enabled;
                Ok(())
            }),
            Self::PinInstance {
                layout_id,
                instance_id,
                pinned,
            } => document.edit_layout(&layout_id, |layout| {
                let item = layout
                    .zones
                    .iter_mut()
                    .flat_map(|zone| &mut zone.items)
                    .find(|entry| entry.instance_id == instance_id)
                    .ok_or_else(|| LayoutError::NotFound(instance_id.clone()))?;
                item.pinned = pinned;
                Ok(())
            }),
            Self::SetInstanceSettings {
                layout_id,
                instance_id,
                settings,
            } => {
                document.edit_layout(&layout_id, |layout| {
                    let item = layout
                        .zones
                        .iter_mut()
                        .flat_map(|zone| &mut zone.items)
                        .find(|entry| entry.instance_id == instance_id)
                        .ok_or_else(|| LayoutError::NotFound(instance_id.clone()))?;
                    item.settings.extend(settings); // preserve unknown existing settings
                    Ok(())
                })
            }
            Self::RemoveInstance {
                layout_id,
                instance_id,
            } => document.edit_layout(&layout_id, |layout| {
                let zone = layout
                    .zones
                    .iter_mut()
                    .find(|zone| {
                        zone.items
                            .iter()
                            .any(|entry| entry.instance_id == instance_id)
                    })
                    .ok_or_else(|| LayoutError::NotFound(instance_id.clone()))?;
                let index = zone
                    .items
                    .iter()
                    .position(|entry| entry.instance_id == instance_id)
                    .ok_or_else(|| LayoutError::NotFound(instance_id.clone()))?;
                zone.items.remove(index);
                Ok(())
            }),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::super::{CLASSIC_ID, Grid, Layout, Zone};
    use super::*;

    #[test]
    fn disabled_on_add_available_only_on_explicit_enable_and_locked_positions_stay() {
        let classic = Layout {
            id: CLASSIC_ID.into(),
            name: "Classic".into(),
            builtin: true,
            locked: true,
            zones: vec![Zone {
                id: "desktop".into(),
                monitors: vec!["DISPLAY1".into()],
                grid: Grid::default(),
                items: vec![],
                extension: Default::default(),
            }],
            extension: Default::default(),
        };
        let mut doc = LayoutDocument::from_classic(classic).unwrap();
        LayoutOperation::CloneLayout {
            source: CLASSIC_ID.into(),
            id: "personal".into(),
            name: "Personal".into(),
        }
        .apply(&mut doc, &[])
        .unwrap();
        doc.select("personal").unwrap();
        let item = LayoutInstance {
            instance_id: "clock".into(),
            component: "@aevora/clock".into(),
            enabled: true,
            pinned: false,
            rect: LayoutRect {
                x: 0,
                y: 0,
                w: 300,
                h: 120,
            },
            z_order: 0,
            settings: Default::default(),
            extension: Default::default(),
        };
        LayoutOperation::AddInstance {
            layout_id: "personal".into(),
            zone_id: "desktop".into(),
            instance: item,
        }
        .apply(&mut doc, &[])
        .unwrap();
        assert!(!doc.active().unwrap().zones[0].items[0].enabled);
        let enable = LayoutOperation::SetInstanceEnabled {
            layout_id: "personal".into(),
            instance_id: "clock".into(),
            enabled: true,
        };
        assert!(enable.clone().apply(&mut doc, &[]).is_err());
        enable.apply(&mut doc, &["@aevora/clock"]).unwrap();
        assert!(doc.active().unwrap().zones[0].items[0].enabled);
        LayoutOperation::SetLocked {
            id: "personal".into(),
            locked: true,
        }
        .apply(&mut doc, &[])
        .unwrap();
        let move_it = LayoutOperation::MoveInstance {
            layout_id: "personal".into(),
            instance_id: "clock".into(),
            rect: LayoutRect {
                x: 13,
                y: 13,
                w: 300,
                h: 120,
            },
            snap: true,
        };
        assert!(move_it.clone().apply(&mut doc, &[]).is_err());
        LayoutOperation::SetLocked {
            id: "personal".into(),
            locked: false,
        }
        .apply(&mut doc, &[])
        .unwrap();
        move_it.apply(&mut doc, &[]).unwrap();
        assert_eq!(doc.active().unwrap().zones[0].items[0].rect.x, 16);
        LayoutOperation::RestoreClassic
            .apply(&mut doc, &[])
            .unwrap();
        assert!(doc.active().unwrap().zones[0].items.is_empty());
    }
}
