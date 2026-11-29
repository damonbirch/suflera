// Cienka warstwa nad komendami Rust (src-tauri/src/lib.rs, transcribe.rs, upload.rs).
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { TrackSegment } from "./transcript";
import type { Meeting, RecordingFiles, RecordingStatus, Settings, TranscriptSegment } from "./types";

export const isTauri = (): boolean => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export function startRecording(): Promise<{ id: string }> {
  return invoke("start_recording");
}

export function stopRecording(): Promise<RecordingFiles> {
  return invoke("stop_recording");
}

export function recordingStatus(): Promise<RecordingStatus> {
  return invoke("recording_status");
}

export function modelReady(): Promise<boolean> {
  return invoke("model_ready");
}

/** Pobiera model Whisper (ok. 550 MB) raz, do katalogu danych aplikacji. */
export function downloadModel(): Promise<void> {
  return invoke("download_model");
}

export function onModelDownloadProgress(
  handler: (p: { received: number; total: number | null }) => void,
): Promise<UnlistenFn> {
  return listen<{ received: number; total: number | null }>("model-download-progress", (e) => handler(e.payload));
}

/** Transkrypcja obu ścieżek na komputerze (Whisper). */
export function transcribeRecording(files: RecordingFiles): Promise<{ mic: TrackSegment[]; system: TrackSegment[] }> {
  return invoke("transcribe_recording", { micPath: files.mic_path, systemPath: files.system_path });
}

/** Notatki i mail z serwera; wysyłany jest tylko tekst transkrypcji. */
export async function analyzeMeeting(
  title: string,
  durationSecs: number,
  transcript: TranscriptSegment[],
  settings: Settings,
): Promise<Meeting> {
  return invoke<Meeting>("analyze_meeting", {
    request: {
      apiBaseUrl: settings.apiBaseUrl,
      apiKey: settings.apiKey,
      body: { title, durationSecs, transcript },
    },
  });
}

export function onTrayToggleRecording(handler: () => void): Promise<UnlistenFn> {
  return listen("tray-toggle-recording", handler);
}

export async function openExternal(url: string): Promise<void> {
  if (isTauri()) await openUrl(url);
  else window.open(url, "_blank", "noopener");
}
