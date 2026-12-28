use serde::{Deserialize, Serialize};

/// Messages sent by the webview through the events websocket.
#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum ClientMessage {
    Subscribe { event: String },
    Unsubscribe { event: String },
}

/// Control messages sent to the webview. Event frames are built by hand
/// (see `event_frame`) to embed the already serialized payload without re-serializing it.
#[derive(Debug, Serialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum ServerMessage {
    /// The subscription is registered, events emitted from now on will be delivered.
    Ack { event: String },
    /// The event is unknown or not allowed for this webview.
    Denied { event: String },
}

/// Builds the `{"type":"event","event":...,"payload":...}` frame from an already serialized payload.
pub fn event_frame(event: &str, payload_json: &str) -> serde_json::Result<String> {
    const PREFIX: &str = r#"{"type":"event","event":"#;
    const PAYLOAD: &str = r#","payload":"#;
    let quoted = serde_json::to_string(event)?;
    // Include the closing brace up front. Appending just one byte to a full
    // preview frame can otherwise double the capacity of a multi-MiB string.
    let len = PREFIX.len() + quoted.len() + PAYLOAD.len() + payload_json.len() + 1;
    let mut frame = String::with_capacity(len);
    frame.push_str(PREFIX);
    frame.push_str(&quoted);
    frame.push_str(PAYLOAD);
    frame.push_str(payload_json);
    frame.push('}');
    Ok(frame)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn event_frame_is_valid_json() {
        let frame = event_frame("media::waveform", r#"{"samples":[0.5]}"#).unwrap();
        let value: serde_json::Value = serde_json::from_str(&frame).unwrap();
        assert_eq!(value["type"], "event");
        assert_eq!(value["event"], "media::waveform");
        assert_eq!(value["payload"]["samples"][0], 0.5);
    }

    #[test]
    fn denied_subscription_is_an_explicit_control_message() {
        let response = ServerMessage::Denied {
            event: "user-changed".to_owned(),
        };
        assert_eq!(
            serde_json::to_value(response).unwrap(),
            serde_json::json!({"type": "denied", "event": "user-changed"})
        );
    }

    #[test]
    fn client_messages_parse() {
        let msg: ClientMessage =
            serde_json::from_str(r#"{"type":"subscribe","event":"power-status"}"#).unwrap();
        assert!(matches!(msg, ClientMessage::Subscribe { event } if event == "power-status"));
    }
}
