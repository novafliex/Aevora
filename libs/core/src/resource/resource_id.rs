use std::sync::LazyLock;

use serde::{Deserialize, Deserializer, Serialize, de::Visitor};

use crate::error::Result;

/// Identifies a resource across its lifecycle.
///
/// - [`ResourceId::Local`] — used during development and for bundled resources.
///   Human-readable `@creator/name` format; never assigned a UUID until published.
/// - [`ResourceId::Remote`] — assigned by the marketplace when a resource is published.
///   All downloaded resources are identified by UUID, not by their original local ID.
#[derive(Debug, Clone, PartialEq, Eq, Hash, JsonSchema)]
#[cfg_attr(feature = "salvo", derive(salvo::oapi::ToSchema))]
#[cfg_attr(
    all(feature = "gen-binds", not(feature = "salvo")),
    derive(ts_rs::TS),
    ts(type = "string & { __brand: 'ResourceId' }")
)]
pub enum ResourceId {
    /// Development / bundled resource. Format: `@creator/name`.
    Local(String),
    /// Published / downloaded resource. Assigned by the marketplace on publication.
    Remote(uuid::Uuid),
}

impl ResourceId {
    fn regex() -> &'static regex::Regex {
        static REGEX: LazyLock<regex::Regex> = LazyLock::new(|| {
            regex::Regex::new(r"^@[a-zA-Z][\w\-]{1,30}[a-zA-Z0-9]\/[a-zA-Z][\w\-]+[a-zA-Z0-9]$")
                .unwrap()
        });
        &REGEX
    }

    pub fn is_valid(&self) -> bool {
        match self {
            ResourceId::Local(id) => Self::regex().is_match(id),
            ResourceId::Remote(_) => true, // UUIDs are always valid
        }
    }

    pub fn validate(&self) -> Result<(), String> {
        if !self.is_valid() {
            let id_str = match self {
                ResourceId::Local(id) => id.as_str(),
                ResourceId::Remote(_) => return Ok(()), // UUIDs are always valid
            };
            return Err(format!(
                "Invalid resource id ({}), should follow the regex: {}",
                id_str,
                Self::regex()
            ));
        }
        Ok(())
    }

    pub fn as_str(&self) -> &str {
        match self {
            ResourceId::Local(id) => id.as_str(),
            ResourceId::Remote(_) => "",
        }
    }

    pub fn starts_with(&self, prefix: &str) -> bool {
        match self {
            ResourceId::Local(id) => id.starts_with(prefix),
            ResourceId::Remote(_) => false,
        }
    }

    /// Creator username of the resource, will be none for remote resources
    pub fn creator(&self) -> Option<String> {
        match self {
            ResourceId::Local(id) => Some(
                id.split('/')
                    .next()
                    .unwrap()
                    .trim_start_matches('@')
                    .to_string(),
            ),
            ResourceId::Remote(_) => None,
        }
    }

    /// Name of the resource, will be none for remote resources
    pub fn resource_name(&self) -> Option<String> {
        match self {
            ResourceId::Local(id) => Some(id.split('/').nth(1).unwrap().to_string()),
            ResourceId::Remote(_) => None,
        }
    }
}

impl Default for ResourceId {
    fn default() -> Self {
        Self::Local("@unknown/unknown".to_owned())
    }
}

impl From<&str> for ResourceId {
    fn from(value: &str) -> Self {
        Self::from(value.to_string())
    }
}

impl From<String> for ResourceId {
    fn from(value: String) -> Self {
        // Try to parse as UUID first, otherwise treat as local ID
        if let Ok(uuid) = uuid::Uuid::try_parse(&value) {
            ResourceId::Remote(uuid)
        } else {
            ResourceId::Local(value)
        }
    }
}

impl From<uuid::Uuid> for ResourceId {
    fn from(value: uuid::Uuid) -> Self {
        ResourceId::Remote(value)
    }
}

impl std::fmt::Display for ResourceId {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ResourceId::Local(id) => write!(f, "{}", id),
            ResourceId::Remote(uuid) => write!(f, "{}", uuid),
        }
    }
}

impl Serialize for ResourceId {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        match self {
            ResourceId::Local(id) => serializer.serialize_str(id),
            ResourceId::Remote(id) => serializer.serialize_str(&id.to_string()),
        }
    }
}

impl<'de> Deserialize<'de> for ResourceId {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: Deserializer<'de>,
    {
        struct ResourceIdVisitor;

        impl<'de> Visitor<'de> for ResourceIdVisitor {
            type Value = ResourceId;

            fn expecting(&self, formatter: &mut std::fmt::Formatter) -> std::fmt::Result {
                write!(
                    formatter,
                    "a string matching the resource ID pattern: {}",
                    ResourceId::regex().as_str()
                )
            }

            fn visit_str<E>(self, value: &str) -> Result<Self::Value, E>
            where
                E: serde::de::Error,
            {
                // this step is to allow deserialize old ids used on older schemas (themes)
                let id = match value {
                    "toolbar" => WidgetId::known_toolbar().0,
                    "weg" => WidgetId::known_weg().0,
                    "wm" => WidgetId::known_wm().0,
                    "wall" => WidgetId::known_wall().0,
                    "settings" => WidgetId::known_settings().0,
                    "launcher" => "@deprecated/launcher".into(),
                    "popup" => WidgetId::known_popup().0,
                    _ => {
                        // Try to parse as UUID first, otherwise treat as local ID
                        if let Ok(uuid) = uuid::Uuid::try_parse(value) {
                            ResourceId::Remote(uuid)
                        } else {
                            ResourceId::Local(value.to_string())
                        }
                    }
                };

                id.validate().map_err(serde::de::Error::custom)?;
                Ok(id)
            }
        }

        deserializer.deserialize_str(ResourceIdVisitor)
    }
}

macro_rules! resource_id_variant {
    ($name:ident) => {
        /// Visual id composed of the creator username and the resource name. e.g. `@username/resource-name`
        #[derive(
            Debug, Clone, Hash, Default, PartialEq, Eq, Serialize, Deserialize, JsonSchema,
        )]
        #[cfg_attr(all(feature = "gen-binds", not(feature = "salvo")), derive(ts_rs::TS))]
        #[cfg_attr(feature = "salvo", derive(salvo::oapi::ToSchema))]
        pub struct $name(ResourceId);
        crate::identifier_impl!($name, ResourceId);

        impl From<ResourceId> for $name {
            fn from(value: ResourceId) -> Self {
                Self(value)
            }
        }
    };
}

resource_id_variant!(PluginId);
resource_id_variant!(IconPackId);
resource_id_variant!(ThemeId);
resource_id_variant!(WidgetId);
resource_id_variant!(WallpaperId);

impl WidgetId {
    /// Historical widget data directory name. Keep the existing profile layout
    /// for compatibility; the name is not injective for local IDs containing hyphens.
    pub fn legacy_data_dir_component(&self) -> String {
        match &self.0 {
            ResourceId::Local(id) => id.trim_start_matches('@').replace('/', "-"),
            ResourceId::Remote(uuid) => uuid.to_string(),
        }
    }

    /// The original namespace is reserved even through case differences or a
    /// hyphenated creator that maps into the same Windows directory prefix.
    pub fn uses_reserved_data_namespace(&self) -> bool {
        self.legacy_data_dir_component()
            .to_ascii_lowercase()
            .starts_with("seelen-")
    }

    /// Legacy folder names can collide on case-insensitive filesystems.
    pub fn shares_legacy_data_folder(&self, other: &Self) -> bool {
        self != other
            && self.legacy_data_dir_component().to_lowercase()
                == other.legacy_data_dir_component().to_lowercase()
    }

    pub fn known_settings() -> Self {
        "@seelen/settings".into()
    }
    pub fn known_weg() -> Self {
        "@seelen/weg".into()
    }
    pub fn known_toolbar() -> Self {
        "@seelen/fancy-toolbar".into()
    }
    pub fn known_wm() -> Self {
        "@seelen/window-manager".into()
    }
    pub fn known_wall() -> Self {
        "@seelen/wallpaper-manager".into()
    }
    pub fn known_popup() -> Self {
        "@seelen/dialog".into()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reserved_widget_data_namespace_includes_windows_aliases() {
        let system = WidgetId::known_toolbar();
        assert_eq!(system.legacy_data_dir_component(), "seelen-fancy-toolbar");
        assert!(system.uses_reserved_data_namespace());
        let case_alias: WidgetId = "@Seelen/fancy-toolbar".into();
        let flattened_alias: WidgetId = "@seelen-fancy/toolbar".into();
        for alias in [case_alias, flattened_alias] {
            assert!(alias.is_valid());
            assert!(system.shares_legacy_data_folder(&alias));
            assert!(alias.uses_reserved_data_namespace());
        }
        let ordinary: WidgetId = "@local/aevora-notes".into();
        assert_eq!(ordinary.legacy_data_dir_component(), "local-aevora-notes");
        assert!(!ordinary.uses_reserved_data_namespace());
        let remote = WidgetId::from(ResourceId::Remote(uuid::Uuid::nil()));
        assert_eq!(
            remote.legacy_data_dir_component(),
            uuid::Uuid::nil().to_string()
        );
        assert!(!remote.uses_reserved_data_namespace());
    }

    #[test]
    fn legacy_local_folder_collision_detection_preserves_exact_ids() {
        let first: WidgetId = "@local/aevora-notes".into();
        let alias: WidgetId = "@local-aevora/notes".into();
        let case_alias: WidgetId = "@LOCAL/Aevora-notes".into();
        let distinct: WidgetId = "@local/aevora-todo".into();
        assert!(first.is_valid() && alias.is_valid() && case_alias.is_valid());
        assert!(first.shares_legacy_data_folder(&alias));
        assert!(first.shares_legacy_data_folder(&case_alias));
        assert!(!first.shares_legacy_data_folder(&first));
        assert!(!first.shares_legacy_data_folder(&distinct));
    }
}
