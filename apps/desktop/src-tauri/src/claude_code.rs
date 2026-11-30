//! TRYB TESTOWY, NIE DO SPRZEDAŻY: notatki przez Claude Code zainstalowany na komputerze
//! użytkownika (`claude -p`), z jego własnym logowaniem. Suflera nie dotyka żadnych tokenów.
//! Przed udostępnieniem aplikacji klientom ten tryb trzeba usunąć: zasady Anthropic nie
//! pozwalają aplikacjom innych firm korzystać z logowania i limitów subskrypcji claude.ai.

use std::io::Write;
use std::path::PathBuf;
use std::process::{Command, Stdio};

use serde::Deserialize;

#[derive(Deserialize)]
pub struct ClaudeCodeRequest {
    pub system: String,
    pub user: String,
    pub schema: serde_json::Value,
}

/// Aplikacje z Findera nie dziedziczą PATH z terminala, więc szukamy w typowych miejscach,
/// a na końcu pytamy powłokę logowania.
fn find_claude() -> Option<PathBuf> {
    let home = std::env::var("HOME").unwrap_or_default();
    let candidates = [
        format!("{home}/.claude/local/claude"),
        format!("{home}/.local/bin/claude"),
        "/opt/homebrew/bin/claude".to_string(),
        "/usr/local/bin/claude".to_string(),
    ];
    if let Some(p) = candidates.iter().map(PathBuf::from).find(|p| p.is_file()) {
        return Some(p);
    }
    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
    let out = Command::new(shell).args(["-lc", "command -v claude"]).output().ok()?;
    let path = String::from_utf8_lossy(&out.stdout).trim().to_string();
    (!path.is_empty()).then(|| PathBuf::from(path))
}

fn run(request: ClaudeCodeRequest) -> Result<serde_json::Value, String> {
    let claude = find_claude()
        .ok_or("Nie znaleziono Claude Code. Zainstaluj go i zaloguj się poleceniem `claude` w Terminalu.")?;
    let schema = serde_json::to_string(&request.schema).map_err(|e| e.to_string())?;

    let mut child = Command::new(claude)
        // Bez narzędzi, MCP i ustawień projektu: sam prompt i schemat, mały kontekst.
        .args(["-p", "--output-format", "json", "--no-session-persistence", "--tools", ""])
        .args(["--strict-mcp-config", "--setting-sources", ""])
        .args(["--system-prompt", &request.system])
        .args(["--json-schema", &schema])
        .current_dir(std::env::temp_dir())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("nie udało się uruchomić Claude Code: {e}"))?;
    child
        .stdin
        .take()
        .ok_or("brak wejścia Claude Code")?
        .write_all(request.user.as_bytes())
        .map_err(|e| e.to_string())?;
    let out = child.wait_with_output().map_err(|e| e.to_string())?;

    let stdout = String::from_utf8_lossy(&out.stdout);
    if !out.status.success() && stdout.trim().is_empty() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(format!("Claude Code zakończył się błędem: {}", err.trim()));
    }
    parse_output(&stdout)
}

/// Wynik `claude -p --output-format json`: obiekt z `structured_output` (przy --json-schema)
/// albo z tekstem w `result`.
fn parse_output(stdout: &str) -> Result<serde_json::Value, String> {
    let json: serde_json::Value =
        serde_json::from_str(stdout.trim()).map_err(|_| format!("nieczytelna odpowiedź Claude Code: {}", stdout.trim()))?;
    if json.get("is_error").and_then(|v| v.as_bool()) == Some(true) {
        let msg = json.get("result").and_then(|v| v.as_str()).unwrap_or("nieznany błąd");
        return Err(format!("Claude Code: {msg}"));
    }
    if let Some(v) = json.get("structured_output").filter(|v| v.is_object()) {
        return Ok(v.clone());
    }
    let text = json.get("result").and_then(|v| v.as_str()).unwrap_or_default().trim();
    let text = text
        .trim_start_matches("```json")
        .trim_start_matches("```")
        .trim_end_matches("```")
        .trim();
    serde_json::from_str(text).map_err(|_| "Claude Code zwrócił notatki w złym formacie.".to_string())
}

#[tauri::command]
pub async fn analyze_claude_code(request: ClaudeCodeRequest) -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(move || run(request))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg(test)]
mod tests {
    use super::parse_output;
    use serde_json::json;

    #[test]
    fn prefers_structured_output() {
        let out = r#"{"type":"result","is_error":false,"result":"","structured_output":{"goal":"x"}}"#;
        assert_eq!(parse_output(out).unwrap(), json!({ "goal": "x" }));
    }

    #[test]
    fn falls_back_to_result_text() {
        let out = r#"{"type":"result","is_error":false,"result":"```json\n{\"goal\":\"y\"}\n```"}"#;
        assert_eq!(parse_output(out).unwrap(), json!({ "goal": "y" }));
    }

    #[test]
    fn reports_errors() {
        let out = r#"{"type":"result","is_error":true,"result":"Not logged in"}"#;
        assert!(parse_output(out).unwrap_err().contains("Not logged in"));
    }
}
