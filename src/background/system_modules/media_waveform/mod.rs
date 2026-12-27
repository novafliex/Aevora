mod application;
mod domain;

use std::sync::Once;

use seelen_core::{handlers::SeelenEvent, system_state::AudioWaveform};

use crate::{app::emit_to_webviews_with_json, error::Result, utils::lock_free::TracedMutex};

use self::{application::WaveformManager, domain::WaveformEvent};

/// Keep only the last tick. Cache its JSON on the first repeat so continuously
/// changing audio never pays for an extra copy of the encoded payload.
#[derive(Default)]
struct WaveformPayload {
    previous: Option<AudioWaveform>,
    encoded: Option<String>,
}

impl WaveformPayload {
    fn encode(&mut self, next: AudioWaveform) -> serde_json::Result<String> {
        // Float equality would conflate -0.0 with 0.0, which have different JSON.
        fn identical(a: &[f32], b: &[f32]) -> bool {
            // Check the newest value first when fresh samples follow a long silence.
            a.len() == b.len()
                && a.last().map(|x| x.to_bits()) == b.last().map(|x| x.to_bits())
                && a.iter().zip(b).all(|(x, y)| x.to_bits() == y.to_bits())
        }

        let repeated = self.previous.as_ref().is_some_and(|last| {
            identical(&last.samples, &next.samples)
                && identical(&last.frequencies, &next.frequencies)
        });
        if repeated && let Some(json) = &self.encoded {
            return Ok(json.clone());
        }
        let json = serde_json::to_string(&next)?;
        self.encoded = repeated.then(|| json.clone());
        self.previous = Some(next);
        Ok(json)
    }
}

/// Manager instance, bridging its events to the webviews on first access.
fn get_manager() -> &'static WaveformManager {
    static REGISTER: Once = Once::new();
    REGISTER.call_once(|| {
        let payload = TracedMutex::new(WaveformPayload::default());
        WaveformManager::subscribe(move |event| match event {
            WaveformEvent::Tick => {
                emit_to_webviews_with_json(SeelenEvent::MediaWaveform, || {
                    let latest = WaveformManager::instance().latest();
                    payload.lock().encode(latest)
                });
            }
        });
    });
    WaveformManager::instance()
}

impl crate::tauri_handlers::Handlers {
    pub fn get_media_waveform() -> Result<AudioWaveform> {
        Ok(get_manager().latest())
    }
}
