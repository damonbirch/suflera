//! Wysyłanie transkrypcji (sam tekst) do serwera Suflery, który przygotowuje notatki i mail.
//! Nagranie zostaje na komputerze. Klucze do usług AI są tylko na serwerze.

use std::time::Duration;

use serde::Deserialize;

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AnalyzeRequest {
    pub api_base_url: String,
    pub api_key: String,
    /// {title, durationSecs, transcript}: przekazywane bez zmian do POST /v1/meetings.
    pub body: serde_json::Value,
}

#[tauri::command]
pub async fn analyze_meeting(request: AnalyzeRequest) -> Result<serde_json::Value, String> {
    let url = format!("{}/v1/meetings", request.api_base_url.trim_end_matches('/'));
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10 * 60))
        .build()
        .map_err(|e| e.to_string())?;

    let res = client
        .post(url)
        .bearer_auth(&request.api_key)
        .json(&request.body)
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
