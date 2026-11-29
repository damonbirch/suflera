//! Nagrywanie rozmowy: mikrofon ("Ja") i dźwięk systemu ("Klient") do dwóch osobnych plików WAV.
//!
//! Dźwięk systemu nagrywamy przez loopback w `cpal`:
//! - macOS 14.6+: Core Audio process tap (cpal tworzy urządzenie agregujące),
//! - Windows: WASAPI loopback na domyślnym urządzeniu wyjściowym.
//! W obu przypadkach wystarczy zbudować strumień *wejściowy* na urządzeniu *wyjściowym*.
//!
//! Każda ścieżka jest zapisywana jako mono, 16-bit, 16 kHz, co wystarcza do transkrypcji
//! i zmniejsza plik ok. 6 razy względem 48 kHz stereo.

use std::{
    fs::File,
    io::BufWriter,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicU32, Ordering},
        mpsc, Arc, Mutex,
    },
    thread::JoinHandle,
    time::Instant,
};

use anyhow::{anyhow, Context, Result};
use cpal::{
    traits::{DeviceTrait, HostTrait, StreamTrait},
    FromSample, Sample, SampleFormat, Stream, SupportedStreamConfig,
};
use serde::Serialize;

/// Częstotliwość próbkowania zapisywanych plików.
pub const OUTPUT_SAMPLE_RATE: u32 = 16_000;

/// Zamienia ramki wielokanałowe na mono i przepróbkowuje je liniowo do `OUTPUT_SAMPLE_RATE`.
pub struct MonoResampler {
    channels: usize,
    /// Ile próbek wejściowych przypada na jedną próbkę wyjściową.
    step: f64,
    /// Pozycja następnej próbki wyjściowej, w jednostkach próbek wejściowych.
    next_out: f64,
    index: u64,
    prev: f32,
    frame_acc: f32,
    frame_fill: usize,
}

impl MonoResampler {
    pub fn new(input_rate: u32, channels: u16) -> Self {
        Self {
            channels: channels.max(1) as usize,
            step: input_rate as f64 / OUTPUT_SAMPLE_RATE as f64,
            next_out: 0.0,
            index: 0,
            prev: 0.0,
            frame_acc: 0.0,
            frame_fill: 0,
        }
    }

    /// Przyjmuje przeplatane próbki (dowolna liczba kanałów) i dopisuje próbki mono 16 kHz do `out`.
    pub fn push_interleaved(&mut self, samples: &[f32], out: &mut Vec<i16>) {
        for &s in samples {
            self.frame_acc += s;
            self.frame_fill += 1;
            if self.frame_fill == self.channels {
                let mono = self.frame_acc / self.channels as f32;
                self.frame_acc = 0.0;
                self.frame_fill = 0;
                self.push_mono(mono, out);
            }
        }
    }

    fn push_mono(&mut self, x: f32, out: &mut Vec<i16>) {
        let i = self.index as f64;
        while self.next_out <= i {
            // Interpolacja między poprzednią próbką (i - 1) a bieżącą (i).
            let frac = (self.next_out - (i - 1.0)) as f32;
            let v = if self.index == 0 { x } else { self.prev + (x - self.prev) * frac };
            out.push((v.clamp(-1.0, 1.0) * i16::MAX as f32) as i16);
            self.next_out += self.step;
        }
        self.prev = x;
        self.index += 1;
    }
}

type Writer = hound::WavWriter<BufWriter<File>>;

/// Jedna nagrywana ścieżka: resampler, plik i bieżący poziom głośności (do wskaźnika w UI).
struct Track {
    resampler: MonoResampler,
    writer: Option<Writer>,
    scratch_f32: Vec<f32>,
    scratch_i16: Vec<i16>,
    level: Arc<AtomicU32>,
}

impl Track {
    fn create(path: &Path, config: &SupportedStreamConfig, level: Arc<AtomicU32>) -> Result<Self> {
        let spec = hound::WavSpec {
            channels: 1,
            sample_rate: OUTPUT_SAMPLE_RATE,
            bits_per_sample: 16,
            sample_format: hound::SampleFormat::Int,
        };
        let writer = hound::WavWriter::create(path, spec)
            .with_context(|| format!("nie można utworzyć pliku {}", path.display()))?;
        Ok(Self {
            resampler: MonoResampler::new(config.sample_rate(), config.channels()),
            writer: Some(writer),
            scratch_f32: Vec::new(),
            scratch_i16: Vec::new(),
            level,
        })
    }

    fn write<T>(&mut self, data: &[T])
    where
        T: Sample,
        f32: FromSample<T>,
    {
        self.scratch_f32.clear();
        self.scratch_f32.extend(data.iter().map(|&s| f32::from_sample(s)));

        let peak = self.scratch_f32.iter().fold(0.0f32, |m, s| m.max(s.abs()));
        self.level.store(peak.to_bits(), Ordering::Relaxed);

        self.scratch_i16.clear();
        self.resampler.push_interleaved(&self.scratch_f32, &mut self.scratch_i16);
        if let Some(w) = self.writer.as_mut() {
            for &s in &self.scratch_i16 {
                // Błąd zapisu pojedynczej próbki nie może zatrzymać wątku audio.
                let _ = w.write_sample(s);
            }
        }
    }

    fn finalize(&mut self) -> Result<()> {
        if let Some(w) = self.writer.take() {
            w.finalize()?;
        }
        Ok(())
    }
}

fn build_stream(
    device: &cpal::Device,
    config: SupportedStreamConfig,
    track: Arc<Mutex<Track>>,
    label: &'static str,
) -> Result<Stream> {
    let err_fn = move |err: cpal::Error| eprintln!("[audio:{label}] {err}");
    let stream_config = config.config();

    macro_rules! stream_for {
        ($t:ty) => {{
            let track = track.clone();
            device.build_input_stream(
                stream_config,
                move |data: &[$t], _: &cpal::InputCallbackInfo| {
                    if let Ok(mut t) = track.try_lock() {
                        t.write(data);
                    }
                },
                err_fn,
                None,
            )?
        }};
    }

    let stream = match config.sample_format() {
        SampleFormat::F32 => stream_for!(f32),
        SampleFormat::I16 => stream_for!(i16),
        SampleFormat::I32 => stream_for!(i32),
        SampleFormat::U16 => stream_for!(u16),
        other => return Err(anyhow!("nieobsługiwany format próbek: {other}")),
    };
    Ok(stream)
}

/// Pliki gotowego nagrania.
#[derive(Debug, Clone, Serialize)]
pub struct RecordingFiles {
    pub id: String,
    pub dir: PathBuf,
    pub mic_path: PathBuf,
    pub system_path: PathBuf,
    pub duration_secs: u64,
}

/// Trwające nagranie. Strumienie `cpal` nie są `Send` na każdej platformie,
/// więc żyją w osobnym wątku, a my trzymamy tylko kanał do jego zatrzymania.
pub struct ActiveRecording {
    pub id: String,
    pub started: Instant,
    stop_tx: mpsc::Sender<()>,
    handle: Option<JoinHandle<Result<RecordingFiles>>>,
    pub mic_level: Arc<AtomicU32>,
    pub system_level: Arc<AtomicU32>,
}

impl ActiveRecording {
    pub fn start(id: String, dir: PathBuf) -> Result<Self> {
        std::fs::create_dir_all(&dir)?;
        let mic_level = Arc::new(AtomicU32::new(0));
        let system_level = Arc::new(AtomicU32::new(0));
        let (stop_tx, stop_rx) = mpsc::channel::<()>();
        let (ready_tx, ready_rx) = mpsc::channel::<Result<()>>();

        let (mic_lvl, sys_lvl, rec_id, rec_dir) =
            (mic_level.clone(), system_level.clone(), id.clone(), dir.clone());
        let started = Instant::now();

        let handle = std::thread::spawn(move || -> Result<RecordingFiles> {
            let setup = (|| -> Result<_> {
                let host = cpal::default_host();
                let mic = host
                    .default_input_device()
                    .ok_or_else(|| anyhow!("nie znaleziono mikrofonu"))?;
                let output = host
                    .default_output_device()
                    .ok_or_else(|| anyhow!("nie znaleziono urządzenia wyjściowego"))?;
                let mic_cfg = mic.default_input_config()?;
                // Loopback: strumień wejściowy na urządzeniu wyjściowym, w jego formacie.
                let sys_cfg = output.default_output_config()?;

                let mic_path = rec_dir.join("mic.wav");
                let system_path = rec_dir.join("system.wav");
                let mic_track = Arc::new(Mutex::new(Track::create(&mic_path, &mic_cfg, mic_lvl)?));
                let sys_track =
                    Arc::new(Mutex::new(Track::create(&system_path, &sys_cfg, sys_lvl)?));

                let mic_stream = build_stream(&mic, mic_cfg, mic_track.clone(), "mic")?;
                let sys_stream = build_stream(&output, sys_cfg, sys_track.clone(), "system")?;
                mic_stream.play()?;
                sys_stream.play()?;
                Ok((mic_stream, sys_stream, mic_track, sys_track, mic_path, system_path))
            })();

            let (mic_stream, sys_stream, mic_track, sys_track, mic_path, system_path) = match setup {
                Ok(v) => {
                    let _ = ready_tx.send(Ok(()));
                    v
                }
                Err(e) => {
                    let msg = format!("{e:#}");
                    let _ = ready_tx.send(Err(e));
                    return Err(anyhow!(msg));
                }
            };

            // Czekamy na polecenie stop (albo zamknięcie aplikacji).
            let _ = stop_rx.recv();
            drop(mic_stream);
            drop(sys_stream);
            mic_track.lock().map_err(|_| anyhow!("blokada ścieżki mikrofonu"))?.finalize()?;
            sys_track.lock().map_err(|_| anyhow!("blokada ścieżki systemu"))?.finalize()?;

            Ok(RecordingFiles {
                id: rec_id,
                dir: rec_dir,
                mic_path,
                system_path,
                duration_secs: started.elapsed().as_secs(),
            })
        });

        // Zgłaszamy błąd konfiguracji od razu (np. brak zgody na nagrywanie).
        match ready_rx.recv() {
            Ok(Ok(())) => {}
            Ok(Err(e)) => {
                let _ = handle.join();
                return Err(e);
            }
            Err(_) => return Err(anyhow!("wątek nagrywania zakończył się przed startem")),
        }

        Ok(Self {
            id,
            started,
            stop_tx,
            handle: Some(handle),
            mic_level,
            system_level,
        })
    }

    pub fn stop(mut self) -> Result<RecordingFiles> {
        let _ = self.stop_tx.send(());
        let handle = self.handle.take().ok_or_else(|| anyhow!("nagranie już zatrzymane"))?;
        handle.join().map_err(|_| anyhow!("wątek nagrywania przerwał pracę"))?
    }

    pub fn levels(&self) -> (f32, f32) {
        (
            f32::from_bits(self.mic_level.load(Ordering::Relaxed)),
            f32::from_bits(self.system_level.load(Ordering::Relaxed)),
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn downsamples_48k_stereo_to_16k_mono() {
        let mut r = MonoResampler::new(48_000, 2);
        // 1 sekunda ciszy w stereo = 96 000 próbek przeplatanych.
        let input = vec![0.0f32; 96_000];
        let mut out = Vec::new();
        r.push_interleaved(&input, &mut out);
        assert_eq!(out.len(), 16_000);
    }

    #[test]
    fn averages_channels() {
        let mut r = MonoResampler::new(16_000, 2);
        let mut out = Vec::new();
        r.push_interleaved(&[1.0, 0.0, 1.0, 0.0], &mut out);
        assert_eq!(out.len(), 2);
        assert!((out[1] as f32 / i16::MAX as f32 - 0.5).abs() < 0.01);
    }

    #[test]
    fn handles_44_1k() {
        let mut r = MonoResampler::new(44_100, 1);
        let mut out = Vec::new();
        r.push_interleaved(&vec![0.25f32; 44_100], &mut out);
        assert!((out.len() as i64 - 16_000).abs() <= 1, "got {}", out.len());
    }
}
