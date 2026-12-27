#[cfg(windows)]
mod windows;

use std::{
    sync::{
        LazyLock,
        atomic::{AtomicU64, Ordering},
    },
    time::{Duration, Instant},
};

use seelen_core::{state::PerformanceMode, system_state::AudioWaveform};

use crate::{
    error::Result,
    event_manager,
    state::PERFORMANCE_MODE,
    system_modules::media_devices::{MediaDevicesEvent, MediaDevicesManager},
    utils::{lock_free::TracedMutex, spawn_named_thread},
};

use super::domain::{
    FFT_BINS, LoopbackCapture, SILENCE_DBFS, WaveformAnalyzer, WaveformEvent, WaveformSystem,
};

#[cfg(windows)]
type Platform = windows::WindowsWaveform;

/// How often the waveform event is emitted to the UI (responsiveness).
const EVENT_FRAMERATE_MS: f32 = 50.0;
/// Audio history fed into the FFT — larger = better frequency resolution, more low-freq bin uniqueness.
const FFT_CAPTURE_WINDOW_FRAME_MS: f32 = 400.0;
const MIN_RING_SIZE: usize = 1024;
/// Time given to the running capture to exit before starting the new one.
const RESTART_DELAY: Duration = Duration::from_millis(80);

pub struct WaveformManager {
    platform: Platform,
    latest: TracedMutex<AudioWaveform>,
    generation: AtomicU64,
}

event_manager!(WaveformManager, WaveformEvent);

impl WaveformManager {
    pub fn instance() -> &'static Self {
        static MANAGER: LazyLock<WaveformManager> = LazyLock::new(|| {
            let m = WaveformManager::create();
            m.init();
            m
        });
        &MANAGER
    }

    fn create() -> Self {
        Self {
            platform: Platform::create(),
            latest: TracedMutex::new(AudioWaveform {
                samples: vec![0.0f32; MIN_RING_SIZE],
                frequencies: vec![SILENCE_DBFS; FFT_BINS],
            }),
            generation: AtomicU64::new(0),
        }
    }

    fn init(&self) {
        Self::start_capture_thread(0);

        // The capture is bound to the default output, so it is reopened when that changes.
        MediaDevicesManager::subscribe(|event| {
            if let MediaDevicesEvent::DefaultOutputChanged = event {
                Self::restart_capture_async();
            }
        });
    }

    pub fn latest(&self) -> AudioWaveform {
        self.latest.lock().clone()
    }

    fn restart_capture_async() {
        // Old captures may sleep longer than RESTART_DELAY while idle. A generation
        // stays obsolete even after the new device starts or another switch arrives.
        let generation = Self::instance().generation.fetch_add(1, Ordering::AcqRel) + 1;
        std::thread::spawn(move || {
            std::thread::sleep(RESTART_DELAY);
            if Self::instance().generation.load(Ordering::Acquire) == generation {
                Self::start_capture_thread(generation);
            }
        });
    }

    fn start_capture_thread(generation: u64) {
        spawn_named_thread("Waveform Capture", move || {
            let manager = Self::instance();
            if manager.generation.load(Ordering::Acquire) != generation {
                return;
            }
            let result = manager
                .platform
                .with_loopback(|capture| manager.run_capture_loop(capture, generation));
            if let Err(e) = result {
                log::error!("Waveform capture thread exited: {e:?}");
            }
        });
    }

    fn run_capture_loop(&self, capture: &mut impl LoopbackCapture, generation: u64) -> Result<()> {
        let sample_rate = capture.sample_rate();

        let frame_size =
            ((sample_rate as f32 * EVENT_FRAMERATE_MS / 1000.0) as usize).max(MIN_RING_SIZE);
        let fft_size =
            ((sample_rate as f32 * FFT_CAPTURE_WINDOW_FRAME_MS / 1000.0) as usize).max(frame_size);
        let emit_interval = Duration::from_secs_f32(frame_size as f32 / sample_rate as f32);

        let mut ring = vec![0.0f32; fft_size];
        let mut write_pos: usize = 0;

        let mut analyzer = WaveformAnalyzer::new(fft_size, sample_rate);
        let mut output = AudioWaveform {
            samples: Vec::with_capacity(fft_size),
            frequencies: Vec::with_capacity(FFT_BINS),
        };
        let mut dirty = true;
        let mut last_emit = Instant::now();

        while self.generation.load(Ordering::Acquire) == generation {
            // Pause when session is not interactive (screen locked / user switched).
            if !crate::platform::session::is_interactive() {
                capture.drain();
                std::thread::sleep(Duration::from_secs(1));
                continue;
            }

            // In Extreme performance mode, skip capture and FFT to save CPU.
            if PERFORMANCE_MODE.load() == PerformanceMode::Extreme {
                capture.drain();
                std::thread::sleep(emit_interval * 4);
                continue;
            }

            let frames = match capture.read(|sample| {
                ring[write_pos] = sample;
                write_pos += 1;
                if write_pos == fft_size {
                    write_pos = 0;
                }
            }) {
                Ok(frames) => frames,
                Err(e) => {
                    log::warn!("Waveform: capture read failed: {e:?}");
                    break;
                }
            };

            dirty |= frames != 0;
            if last_emit.elapsed() >= emit_interval {
                if self.generation.load(Ordering::Acquire) != generation {
                    break;
                }
                last_emit = Instant::now();
                if dirty {
                    analyzer.analyze(&ring, write_pos, &mut output);
                    let mut latest = self.latest.lock();
                    if self.generation.load(Ordering::Acquire) != generation {
                        break;
                    }
                    std::mem::swap(&mut *latest, &mut output);
                    dirty = false;
                }
                // Preserve the event cadence even when the device supplied no new samples.
                Self::send(WaveformEvent::Tick);
            }

            if frames == 0 {
                std::thread::sleep(Duration::from_millis(5));
            }
        }

        Ok(())
    }
}
