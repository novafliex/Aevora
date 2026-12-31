use std::{ops::Range, sync::Arc};

use rustfft::{Fft, FftPlanner, num_complex::Complex};
use seelen_core::system_state::AudioWaveform;

use crate::error::Result;

pub const FFT_BINS: usize = 128;
pub const SILENCE_DBFS: f32 = -120.0;

/// OS contract of the waveform module: a loopback capture of what the default output plays.
pub trait WaveformSystem: Sized + Send + Sync {
    type Capture: LoopbackCapture;

    /// Builds the native struct. Never fails: no OS calls here.
    fn create() -> Self;

    /// Opens a loopback capture on the current default output and runs `f` with it, on the
    /// calling thread. The capture is closed when `f` returns.
    fn with_loopback<F>(&self, f: F) -> Result<()>
    where
        F: FnOnce(&mut Self::Capture) -> Result<()>;
}

/// An open loopback capture.
pub trait LoopbackCapture {
    fn sample_rate(&self) -> u32;

    /// Reads every pending frame, mixed down to mono, into `push`.
    /// Returns the number of frames read (0 when nothing was pending).
    fn read<F: FnMut(f32)>(&mut self, push: F) -> Result<usize>;

    /// Discards every pending frame, so the OS buffer doesn't overflow while paused.
    fn drain(&mut self);
}

#[derive(Debug, Clone)]
pub enum WaveformEvent {
    Tick,
}

/// The FFT size and sample rate are fixed for the lifetime of a capture device.
pub struct WaveformAnalyzer {
    fft: Arc<dyn Fft<f32>>,
    window: Vec<f32>,
    bins: [Range<usize>; FFT_BINS],
    buffer: Vec<Complex<f32>>,
    scratch: Vec<Complex<f32>>,
}

impl WaveformAnalyzer {
    pub fn new(n: usize, sample_rate: u32) -> Self {
        let fft = FftPlanner::new().plan_fft_forward(n);
        let window = (0..n)
            .map(|i| 0.5 * (1.0 - (2.0 * std::f32::consts::PI * i as f32 / (n - 1) as f32).cos()))
            .collect();

        // Preserve the logarithmic spacing from 20 Hz to Nyquist (capped at 20 kHz).
        let half = n / 2;
        let nyquist = sample_rate as f32 / 2.0;
        let hz_per_fft_bin = nyquist / half as f32;
        let log_ratio = (nyquist.min(20_000.0) / 20.0).ln();
        let boundary = |b: usize| {
            let t = b as f32 / FFT_BINS as f32;
            (20.0 * (t * log_ratio).exp() / hz_per_fft_bin) as usize
        };
        let bins = std::array::from_fn(|b| {
            let start = boundary(b).min(half - 1);
            start..boundary(b + 1).clamp(start + 1, half)
        });

        Self {
            scratch: vec![Complex::default(); fft.get_inplace_scratch_len()],
            fft,
            window,
            bins,
            buffer: vec![Complex::default(); n],
        }
    }

    /// Write chronological samples and dBFS magnitudes into the reusable back buffer.
    pub fn analyze(&mut self, ring: &[f32], write_pos: usize, output: &mut AudioWaveform) {
        let n = ring.len();
        debug_assert_eq!(n, self.fft.len());
        debug_assert!(write_pos < n);
        output.samples.clear();
        output.samples.extend_from_slice(&ring[write_pos..]);
        output.samples.extend_from_slice(&ring[..write_pos]);
        output.frequencies.resize(FFT_BINS, SILENCE_DBFS);

        // A silent packet alone is insufficient: the window may still contain older audio.
        if output.samples.iter().all(|&s| s == 0.0) {
            output.frequencies.fill(SILENCE_DBFS);
            return;
        }

        for ((slot, sample), weight) in self
            .buffer
            .iter_mut()
            .zip(&output.samples)
            .zip(&self.window)
        {
            *slot = Complex::new(sample * weight, 0.0);
        }
        self.fft
            .process_with_scratch(&mut self.buffer, &mut self.scratch);

        for (level, range) in output.frequencies.iter_mut().zip(&self.bins) {
            let avg_mag = self.buffer[range.clone()]
                .iter()
                .map(|c| c.norm() / n as f32)
                .sum::<f32>()
                / range.len() as f32;
            *level = if avg_mag > 1e-10 {
                (20.0 * avg_mag.log10()).max(SILENCE_DBFS)
            } else {
                SILENCE_DBFS
            };
        }
    }
}
