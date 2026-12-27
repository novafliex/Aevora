use std::collections::HashSet;

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

#[derive(Debug, Default, Clone, Copy, Serialize, Deserialize, JsonSchema)]
#[cfg_attr(all(feature = "gen-binds", not(feature = "salvo")), derive(ts_rs::TS), ts(repr(enum = name)))]
pub enum CanvasSize {
    #[default]
    Small,
    Medium,
    Large,
}

#[derive(Debug, Default, Clone, Serialize, Deserialize, JsonSchema)]
#[cfg_attr(all(feature = "gen-binds", not(feature = "salvo")), derive(ts_rs::TS))]
#[serde(default, rename_all = "camelCase")]
pub struct WegPluginItem {
    pub scopes: HashSet<String>,
    // JS function definition for content to display in the item.
    pub render: String,
    /// Size of the canvas to draw on. Size changes based on dock orientation (horizontal or vertical).
    pub canvas_size: CanvasSize,
    /// If true, `render` is expected to return a custom icon key (string) instead of
    /// drawing on the canvas. The item will be displayed using that custom icon.
    pub no_canvas: bool,
    /// JS function definition for content to display in tooltip of the item.
    pub tooltip: Option<String>,
    /// JS function definition for content to display in badge of the item.
    pub badge: Option<String>,
    /// JS function definition that will be executed when the item is clicked.
    pub on_click: Option<String>,
    /// Optional wheel gestures, evaluated with the same scopes as the click action.
    pub on_wheel_up: Option<String>,
    pub on_wheel_down: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dock_gestures_round_trip_and_are_optional() {
        let old: WegPluginItem = serde_json::from_str(r#"{"render":"return 1"}"#).unwrap();
        assert!(old.on_wheel_up.is_none() && old.on_wheel_down.is_none());
        let item: WegPluginItem =
            serde_json::from_str(r#"{"onWheelUp":"up()","onWheelDown":"down()"}"#).unwrap();
        let json = serde_json::to_value(item).unwrap();
        assert_eq!(json["onWheelUp"], "up()");
        assert_eq!(json["onWheelDown"], "down()");
    }
}
