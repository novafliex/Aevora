//! Aevora V3 component registry, layout model and host-independent lifecycle.
//! Added by Fliex's Aevora project, 2026-12-21.
//! SPDX-License-Identifier: AGPL-3.0-or-later
//! No renderer, OS listener, worker or configuration write is started by registration.

mod layout;
mod lifecycle;
mod operations;

pub use layout::*;
pub use lifecycle::*;
pub use operations::*;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ComponentKind {
    Native,
    Web,
    Legacy,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DisplayMode {
    Desktop,
    Dock,
    Popup,
    Settings,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ComponentDefinition {
    pub id: &'static str,
    pub label: &'static str,
    pub kind: ComponentKind,
    pub display: DisplayMode,
    /// Existing components keep their original configuration and ownership.
    pub legacy_managed: bool,
}

const COMPONENTS: &[ComponentDefinition] = &[
    ComponentDefinition {
        id: "@seelen/weg",
        label: "Dock",
        kind: ComponentKind::Web,
        display: DisplayMode::Dock,
        legacy_managed: true,
    },
    ComponentDefinition {
        id: "@seelen/fancy-toolbar",
        label: "System status",
        kind: ComponentKind::Web,
        display: DisplayMode::Desktop,
        legacy_managed: true,
    },
    ComponentDefinition {
        id: "@local/fliex-clock",
        label: "Classic clock",
        kind: ComponentKind::Legacy,
        display: DisplayMode::Desktop,
        legacy_managed: true,
    },
    ComponentDefinition {
        id: "@local/developer-shortcuts",
        label: "AI and development workspace",
        kind: ComponentKind::Legacy,
        display: DisplayMode::Desktop,
        legacy_managed: true,
    },
    ComponentDefinition {
        id: "@seelen/settings",
        label: "Settings",
        kind: ComponentKind::Web,
        display: DisplayMode::Settings,
        legacy_managed: true,
    },
    ComponentDefinition {
        id: "@aevora/clock",
        label: "Native clock",
        kind: ComponentKind::Native,
        display: DisplayMode::Desktop,
        legacy_managed: false,
    },
    ComponentDefinition {
        id: "@aevora/dock",
        label: "Native Dock",
        kind: ComponentKind::Native,
        display: DisplayMode::Dock,
        legacy_managed: false,
    },
    ComponentDefinition {
        id: "@aevora/status",
        label: "Native system status",
        kind: ComponentKind::Native,
        display: DisplayMode::Desktop,
        legacy_managed: false,
    },
    ComponentDefinition {
        id: "@aevora/workspace",
        label: "AI and development workspace",
        kind: ComponentKind::Native,
        display: DisplayMode::Desktop,
        legacy_managed: false,
    },
    ComponentDefinition {
        id: "@aevora/file-shelf",
        label: "File Shelf",
        kind: ComponentKind::Native,
        display: DisplayMode::Popup,
        legacy_managed: false,
    },
    ComponentDefinition {
        id: "@aevora/calendar",
        label: "Calendar",
        kind: ComponentKind::Native,
        display: DisplayMode::Desktop,
        legacy_managed: false,
    },
    ComponentDefinition {
        id: "@aevora/clipboard",
        label: "Clipboard",
        kind: ComponentKind::Native,
        display: DisplayMode::Popup,
        legacy_managed: false,
    },
    ComponentDefinition {
        id: "@aevora/recent-files",
        label: "Recent Files",
        kind: ComponentKind::Native,
        display: DisplayMode::Popup,
        legacy_managed: false,
    },
    ComponentDefinition {
        id: "@aevora/quick-search",
        label: "Quick Search",
        kind: ComponentKind::Native,
        display: DisplayMode::Popup,
        legacy_managed: false,
    },
    ComponentDefinition {
        id: "@aevora/quick-notes",
        label: "Quick Notes",
        kind: ComponentKind::Native,
        display: DisplayMode::Desktop,
        legacy_managed: false,
    },
    ComponentDefinition {
        id: "@aevora/focus",
        label: "Focus",
        kind: ComponentKind::Native,
        display: DisplayMode::Desktop,
        legacy_managed: false,
    },
    ComponentDefinition {
        id: "@aevora/countdown",
        label: "Countdown",
        kind: ComponentKind::Native,
        display: DisplayMode::Desktop,
        legacy_managed: false,
    },
    ComponentDefinition {
        id: "@aevora/downloads",
        label: "Downloads",
        kind: ComponentKind::Native,
        display: DisplayMode::Popup,
        legacy_managed: false,
    },
    ComponentDefinition {
        id: "@aevora/performance",
        label: "Performance",
        kind: ComponentKind::Native,
        display: DisplayMode::Desktop,
        legacy_managed: false,
    },
];

pub fn component_catalog() -> &'static [ComponentDefinition] {
    COMPONENTS
}

pub fn component_definition(id: &str) -> Option<&'static ComponentDefinition> {
    COMPONENTS.iter().find(|component| component.id == id)
}

/// An installed host chooses availability independently of the catalog. Declaring
/// a planned component never makes it runnable, and never changes user settings.
pub fn native_component_available(id: &str, implemented: &[&str]) -> bool {
    component_definition(id).is_some_and(|component| {
        component.kind == ComponentKind::Native
            && !component.legacy_managed
            && implemented.contains(&id)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn registration_has_unique_ids_and_never_enables_unimplemented_components() {
        let ids: std::collections::HashSet<_> =
            component_catalog().iter().map(|item| item.id).collect();
        assert_eq!(ids.len(), component_catalog().len());
        assert!(!native_component_available("@aevora/file-shelf", &[]));
        assert!(native_component_available(
            "@aevora/clock",
            &["@aevora/clock"]
        ));
        assert!(!native_component_available(
            "@local/fliex-clock",
            &["@local/fliex-clock"]
        ));
        assert!(!native_component_available(
            "@other/unrecognized",
            &["@other/unrecognized"]
        ));
    }
}
