// Transkrypcja na komputerze: Whisper (whisper.cpp) z modelem large-v3-turbo.
// Nagranie nie opuszcza komputera; na serwer idzie tylko tekst.

use std::path::{Path, PathBuf};

use anyhow::{anyhow, Context, Result};
use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::AsyncWriteExt;
use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

/// Model skwantyzowany (ok. 550 MB): dobra polszczyzna przy rozsądnym rozmiarze i szybkości.
const MODEL_FILE: &str = "ggml-large-v3-turbo-q5_0.bin";
const MODEL_URL: &str = "https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-large-v3-turbo-q5_0.bin";

/// Fragmenty, w których ścieżka jest prawie cicha, odrzucamy: Whisper potrafi „usłyszeć”
/// w ciszy zdania typu „Napisy wykonane przez…”.
const MIN_RMS: f32 = 0.004;
const MAX_NO_SPEECH: f32 = 0.6;

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Segment {
    pub start: f64,
    pub end: f64,
    pub text: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackTranscripts {
    pub mic: Vec<Segment>,
    pub system: Vec<Segment>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct DownloadProgress {
    received: u64,
    total: Option<u64>,
}

fn model_path(app: &AppHandle) -> Result<PathBuf> {
    Ok(app.path().app_data_dir()?.join("models").join(MODEL_FILE))
}

#[tauri::command]
pub fn model_ready(app: AppHandle) -> Result<bool, String> {
    model_path(&app).map(|p| p.exists()).map_err(|e| e.to_string())
}

/// Pobiera model raz, do katalogu danych aplikacji. Postęp leci zdarzeniem "model-download-progress".
#[tauri::command]
pub async fn download_model(app: AppHandle) -> Result<(), String> {
    download(&app).await.map_err(|e| format!("{e:#}"))
}

async fn download(app: &AppHandle) -> Result<()> {
    let path = model_path(app)?;
    if path.exists() {
        return Ok(());
    }
    tokio::fs::create_dir_all(path.parent().unwrap()).await?;
    let part = path.with_extension("part");

    let mut res = reqwest::get(MODEL_URL).await?.error_for_status()?;
    let total = res.content_length();
    let mut file = tokio::fs::File::create(&part).await?;
    let mut received: u64 = 0;
    let mut last_emit: u64 = 0;
    while let Some(chunk) = res.chunk().await? {
        file.write_all(&chunk).await?;
        received += chunk.len() as u64;
        if received - last_emit > 2_000_000 {
            last_emit = received;
            let _ = app.emit("model-download-progress", DownloadProgress { received, total });
        }
    }
    file.flush().await?;
    drop(file);
    if let Some(t) = total {
        if received != t {
            return Err(anyhow!("pobieranie przerwane ({received} z {t} bajtów)"));
        }
    }
    tokio::fs::rename(&part, &path).await?;
    let _ = app.emit("model-download-progress", DownloadProgress { received, total });
    Ok(())
}

#[tauri::command]
pub async fn transcribe_recording(
    app: AppHandle,
    mic_path: String,
    system_path: String,
) -> Result<TrackTranscripts, String> {
    let model = model_path(&app).map_err(|e| e.to_string())?;
    tauri::async_runtime::spawn_blocking(move || transcribe_tracks(&model, &mic_path, &system_path))
        .await
        .map_err(|e| e.to_string())?
        .map_err(|e| format!("{e:#}"))
}

fn transcribe_tracks(model: &Path, mic: &str, system: &str) -> Result<TrackTranscripts> {
    if !model.exists() {
        return Err(anyhow!("brak modelu rozpoznawania mowy, pobierz go najpierw"));
    }
    let ctx = WhisperContext::new_with_params(model.to_str().unwrap_or_default(), WhisperContextParameters::default())
        .map_err(|e| anyhow!("nie udało się wczytać modelu: {e}"))?;
    Ok(TrackTranscripts {
        mic: transcribe_file(&ctx, mic).context("ścieżka mikrofonu")?,
        system: transcribe_file(&ctx, system).context("ścieżka dźwięku komputera")?,
    })
}

fn read_wav(path: &str) -> Result<Vec<f32>> {
    let reader = hound::WavReader::open(path)?;
    let samples = reader
        .into_samples::<i16>()
        .map(|s| s.map(|v| v as f32 / 32768.0))
        .collect::<Result<Vec<_>, _>>()?;
    Ok(samples)
}

fn rms(samples: &[f32]) -> f32 {
    if samples.is_empty() {
        return 0.0;
    }
    (samples.iter().map(|s| s * s).sum::<f32>() / samples.len() as f32).sqrt()
}

fn transcribe_file(ctx: &WhisperContext, path: &str) -> Result<Vec<Segment>> {
    let audio = read_wav(path)?;
    // Krótsze niż pół sekundy albo cała ścieżka cicha: nic do rozpoznania.
    if audio.len() < 8_000 || rms(&audio) < MIN_RMS / 4.0 {
        return Ok(vec![]);
    }
    let mut state = ctx.create_state().map_err(|e| anyhow!("{e}"))?;
    let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
    params.set_language(Some("pl"));
    params.set_no_context(true);
    params.set_suppress_blank(true);
    params.set_print_special(false);
    params.set_print_progress(false);
    params.set_print_realtime(false);
    params.set_print_timestamps(false);
    let threads = std::thread::available_parallelism().map(|n| n.get()).unwrap_or(4).min(8);
    params.set_n_threads(threads as i32);

    state.full(params, &audio).map_err(|e| anyhow!("{e}"))?;

    let mut out = Vec::new();
    for seg in state.as_iter() {
        // Znaczniki czasu whisper.cpp są w setnych sekundy.
        let start = seg.start_timestamp() as f64 / 100.0;
        let end = seg.end_timestamp() as f64 / 100.0;
        let text = seg.to_str_lossy().map_err(|e| anyhow!("{e}"))?.trim().to_string();
        let from = ((start * 16_000.0) as usize).min(audio.len());
        let to = ((end * 16_000.0) as usize).clamp(from, audio.len());
        if keep_segment(&text, rms(&audio[from..to]), seg.no_speech_probability()) {
            out.push(Segment { start, end, text });
        }
    }
    Ok(out)
}

fn keep_segment(text: &str, level: f32, no_speech: f32) -> bool {
    !text.is_empty() && level >= MIN_RMS && no_speech <= MAX_NO_SPEECH
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn drops_quiet_or_empty_segments() {
        assert!(keep_segment("Dzień dobry.", 0.05, 0.1));
        assert!(!keep_segment("Napisy wykonane przez…", 0.0005, 0.1));
        assert!(!keep_segment("Dzień dobry.", 0.05, 0.9));
        assert!(!keep_segment("", 0.05, 0.1));
    }

    #[test]
    fn rms_of_silence_and_tone() {
        assert_eq!(rms(&[]), 0.0);
        assert!((rms(&[0.5, -0.5, 0.5, -0.5]) - 0.5).abs() < 1e-6);
    }
}
