//! Global events transport: a websocket per webview served by the local http server.
//! Events targeted to a single webview still use tauri (`emit_to` / `webview.listen`).

mod connection;
mod hub;
mod protocol;
mod tokens;

use seelen_core::handlers::SelfEventsToken;

use super::http::event_port;

pub use connection::events_ws;
pub use hub::EVENTS_HUB;

impl crate::tauri_handlers::Handlers {
    pub async fn get_self_token(
        webview: tauri::WebviewWindow,
    ) -> crate::error::Result<SelfEventsToken> {
        let port = event_port().await?;
        Ok(SelfEventsToken {
            token: tokens::get_or_create(webview.label()).to_string(),
            endpoint: format!("ws://127.0.0.1:{port}/events"),
        })
    }
}

pub fn revoke(label: &str) {
    tokens::revoke(label);
    EVENTS_HUB.close_webview(label);
}
