//! Wysyłanie transkrypcji (sam tekst) do serwera Suflery, który przygotowuje notatki i mail.
//! Nagranie zostaje na komputerze. Klucze do usług AI są tylko na serwerze,
//! poza trybem testowym bez serwera (`analyze_direct`), gdzie użytkownik podaje własny klucz Anthropic.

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

/// Tryb bez serwera (do testów na własnym Macu): aplikacja sama woła Claude z kluczem
/// Anthropic użytkownika. Prompt i schemat przychodzą z frontendu (src/lib/direct.ts).
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DirectRequest {
    pub anthropic_key: String,
    pub system: String,
    pub user: String,
    pub schema: serde_json::Value,
}

#[tauri::command]
pub async fn analyze_direct(request: DirectRequest) -> Result<serde_json::Value, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(10 * 60))
        .build()
        .map_err(|e| e.to_string())?;

    let body = serde_json::json!({
        "model": "claude-opus-5-5",
        "max_tokens": 16000,
        "system": request.system,
        "messages": [{ "role": "user", "content": request.user }],
        "output_config": {
            "effort": "high",
            "format": { "type": "json_schema", "schema": request.schema }
        },
        "fallbacks": "default"
    });

    let res = client
        .post("https://api.anthropic.com/v1/messages")
        .header("x-api-key", request.anthropic_key.trim())
        .header("anthropic-version", "2026-10-21")
        .header("anthropic-beta", "server-side-fallback-2026-07-01")
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("błąd połączenia z Claude: {e}"))?;

    let status = res.status();
    let json: serde_json::Value = res
        .json()
        .await
        .map_err(|e| format!("nieczytelna odpowiedź Claude ({status}): {e}"))?;
    if !status.is_success() {
        let msg = json
            .pointer("/error/message")
            .and_then(|v| v.as_str())
            .unwrap_or("nieznany błąd");
        return Err(format!("Claude zwrócił {status}: {msg}"));
    }
    parse_direct_response(&json)
}

fn parse_direct_response(json: &serde_json::Value) -> Result<serde_json::Value, String> {
    match json.get("stop_reason").and_then(|v| v.as_str()) {
        Some("refusal") => return Err("Model odmówił przygotowania notatek.".into()),
        Some("max_tokens") => return Err("Notatki zostały ucięte (za długa odpowiedź).".into()),
        _ => {}
    }
    let text: String = json
        .get("content")
        .and_then(|c| c.as_array())
        .map(|blocks| {
            blocks
                .iter()
                .filter(|b| b.get("type").and_then(|t| t.as_str()) == Some("text"))
                .filter_map(|b| b.get("text").and_then(|t| t.as_str()))
                .collect()
        })
        .unwrap_or_default();
    serde_json::from_str(&text).map_err(|_| "Model zwrócił notatki w złym formacie.".to_string())
}

#[cfg(test)]
mod tests {
    use super::parse_direct_response;
    use serde_json::json;

    #[test]
    fn reads_json_from_text_blocks() {
        let res = json!({
            "stop_reason": "end_turn",
            "content": [
                { "type": "thinking", "thinking": "" },
                { "type": "text", "text": "{\"goal\":\"x\"}" }
            ]
        });
        assert_eq!(parse_direct_response(&res).unwrap(), json!({ "goal": "x" }));
    }

    #[test]
    fn refusal_is_an_error() {
        let res = json!({ "stop_reason": "refusal", "content": [] });
        assert!(parse_direct_response(&res).is_err());
    }
}
