mod audio;
mod calendar;
mod meeting_detect;
mod transcribe;
mod claude_code;
mod upload;

use std::sync::Mutex;

use audio::{ActiveRecording, RecordingFiles};
use serde::Serialize;
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, State,
};

#[derive(Default)]
struct RecorderState(Mutex<Option<ActiveRecording>>);

#[derive(Serialize)]
struct StartedRecording {
    id: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct RecordingStatus {
    recording: bool,
    id: Option<String>,
    elapsed_secs: u64,
    mic_level: f32,
    system_level: f32,
}

fn new_recording_id() -> String {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or_default();
    format!("rec-{now}")
}

#[tauri::command]
fn start_recording(app: AppHandle, state: State<'_, RecorderState>) -> Result<StartedRecording, String> {
    let mut guard = state.0.lock().map_err(|e| e.to_string())?;
    if guard.is_some() {
        return Err("Nagrywanie już trwa.".into());
    }
    let id = new_recording_id();
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| e.to_string())?
        .join("recordings")
        .join(&id);
    let rec = ActiveRecording::start(id.clone(), dir).map_err(|e| format!("{e:#}"))?;
    *guard = Some(rec);
    let _ = app.emit("recording-changed", true);
    Ok(StartedRecording { id })
}

#[tauri::command]
fn stop_recording(app: AppHandle, state: State<'_, RecorderState>) -> Result<RecordingFiles, String> {
    let rec = state
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .take()
        .ok_or("Nic nie jest nagrywane.")?;
    let files = rec.stop().map_err(|e| format!("{e:#}"))?;
    let _ = app.emit("recording-changed", false);
    Ok(files)
}

#[tauri::command]
fn recording_status(state: State<'_, RecorderState>) -> Result<RecordingStatus, String> {
    let guard = state.0.lock().map_err(|e| e.to_string())?;
    Ok(match guard.as_ref() {
        Some(rec) => {
            let (mic, sys) = rec.levels();
            RecordingStatus {
                recording: true,
                id: Some(rec.id.clone()),
                elapsed_secs: rec.started.elapsed().as_secs(),
                mic_level: mic,
                system_level: sys,
            }
        }
        None => RecordingStatus {
            recording: false,
            id: None,
            elapsed_secs: 0,
            mic_level: 0.0,
            system_level: 0.0,
        },
    })
}

fn show_main_window(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .manage(RecorderState::default())
        .invoke_handler(tauri::generate_handler![
            start_recording,
            stop_recording,
            recording_status,
            upload::analyze_meeting,
            upload::analyze_direct,
            claude_code::analyze_claude_code,
            transcribe::model_ready,
            transcribe::download_model,
            transcribe::transcribe_recording,
            calendar::calendar_meeting
        ])
        .setup(|app| {
            let open = MenuItem::with_id(app, "open", "Otwórz Suflerę", true, None::<&str>)?;
            let record = MenuItem::with_id(app, "record", "Nagrywaj / zakończ", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Zamknij", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&open, &record, &quit])?;

            let mut tray = TrayIconBuilder::with_id("main")
                .tooltip("Suflera")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "open" => show_main_window(app),
                    "record" => {
                        show_main_window(app);
                        let _ = app.emit("tray-toggle-recording", ());
                    }
                    "quit" => app.exit(0),
                    _ => {}
                });
            if let Some(icon) = app.default_window_icon() {
                tray = tray.icon(icon.clone());
            }
            tray.build(app)?;
            meeting_detect::spawn(app.handle().clone());
            Ok(())
        })
        // Zamknięcie okna chowa je, a Suflera dalej czuwa w pasku menu i wykrywa spotkania.
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                let _ = window.hide();
            }
        })
        .run(tauri::generate_context!())
        .expect("błąd uruchamiania aplikacji Suflera");
}
