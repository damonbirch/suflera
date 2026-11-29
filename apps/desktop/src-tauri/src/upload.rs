//! Wysyłanie gotowego nagrania do backendu Suflery, który robi transkrypcję i notatki.
//! Klucze do usług AI są tylko na serwerze, nigdy w aplikacji.

use std::{path::PathBuf, time::Duration};

use reqwest::multipart::{Form, Part};
use serde::Deserialize;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProcessRequest {
    pub api_base_url: String,
    pub api_key: String,
    pub title: String,
    pub mic_path: PathBuf,
    pub system_path: PathBuf,
    pub duration_secs: u64,
}

async fn wav_part(path: &PathBuf, name: &str) -> Result<Part, String> {
    let bytes = tokio::fs::read(path)
        .await
        .map_err(|e| format!("nie można odczytać {}: {e}", path.display()))?;
    Part::bytes(bytes)
        .file_name(format!("{name}.wav"))
        .mime_str("audio/wav")
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn process_recording(request: ProcessRequest) -> Result<serde_json::Value, String> {
    let form = Form::new()
        .text("title", request.title.clone())
        .text("durationSecs", request.duration_secs.to_string())
        .part("mic", wav_part(&request.mic_path, "mic").await?)
        .part("system", wav_part(&request.system_path, "system").await?);

    let url = format!("{}/v1/meetings", request.api_base_url.trim_end_matches('/'));
    let client = reqwest::Client::builder()
        // Długie spotkanie = długa transkrypcja i analiza.
        .timeout(Duration::from_secs(15 * 60))
        .build()
        .map_err(|e| e.to_string())?;

    let res = client
        .post(url)
        .bearer_auth(&request.api_key)
        .multipart(form)
        .send()
        .await
        .map_err(|e| format!("błąd połączenia z serwerem: {e}"))?;

    let status = res.status();
    let body: serde_json::Value = res
        .json()
        .await
        .map_err(|e| format!("nieczytelna odpowiedź serwera ({status}): {e}"))?;
    if !status.is_success() {
        let msg = body
            .get("error")
            .and_then(|v| v.as_str())
            .unwrap_or("nieznany błąd");
        return Err(format!("serwer zwrócił {status}: {msg}"));
    }
    Ok(body)
}
