// Cienka warstwa nad komendami Rust (src-tauri/src/lib.rs, transcribe.rs, upload.rs).
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { isPermissionGranted, requestPermission, sendNotification } from "@tauri-apps/plugin-notification";
import { openUrl } from "@tauri-apps/plugin-opener";
import { ANALYSIS_SCHEMA, claudeApiKey, connectionMode, type DirectAnalysis, SYSTEM_PROMPT, transcriptToText, userPrompt } from "./direct";
import type { TrackSegment } from "./transcript";
import type { Attendee, Meeting, RecordingFiles, RecordingStatus, Settings, TranscriptSegment } from "./types";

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

/** Notatki i mail z serwera; wysyłany jest tylko tekst transkrypcji.
 * Gdy zamiast klucza Suflery podano klucz Anthropic ("sk-ant-..."), aplikacja woła Claude sama, bez serwera. */
export async function analyzeMeeting(
  title: string,
  durationSecs: number,
  transcript: TranscriptSegment[],
  settings: Settings,
  attendees: Attendee[] = [],
): Promise<Meeting> {
  const mode = connectionMode(settings);
  const claudeCode = mode === "claude-code";
  if (mode !== "server") {
    const anthropicKey = claudeApiKey(settings);
    if (!claudeCode && !anthropicKey) throw new Error("Brak klucza Claude API. Wpisz go w „Połączenie”.");
    const prompt = {
      system: SYSTEM_PROMPT,
      user: userPrompt(title, transcriptToText(transcript), attendees),
      schema: ANALYSIS_SCHEMA,
    };
    const { title: suggestedTitle, ...analysis } = claudeCode
      ? await invoke<DirectAnalysis>("analyze_claude_code", { request: prompt })
      : await invoke<DirectAnalysis>("analyze_direct", { request: { anthropicKey, ...prompt } });
    return {
      id: crypto.randomUUID(),
      // Domyślny tytuł ("Spotkanie 29 lis, 14:00") zastępujemy propozycją modelu, jak serwer.
      title: title.startsWith("Spotkanie ") ? suggestedTitle : title,
      createdAt: new Date().toISOString(),
      durationSecs,
      transcript,
      analysis,
    };
  }
  return invoke<Meeting>("analyze_meeting", {
    request: {
      apiBaseUrl: settings.apiBaseUrl,
      apiKey: settings.apiKey,
      body: { title, durationSecs, transcript, attendees },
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

/** Zdarzenia z wykrywania spotkań (src-tauri/src/meeting_detect.rs): która aplikacja używa mikrofonu. */
export function onMeetingStarted(handler: (app: string) => void): Promise<UnlistenFn> {
  return listen<{ app: string }>("meeting-started", (e) => handler(e.payload.app));
}

export function onMeetingEnded(handler: (app: string) => void): Promise<UnlistenFn> {
  return listen<{ app: string }>("meeting-ended", (e) => handler(e.payload.app));
}

/** Powiadomienie systemowe i okno Suflery na wierzchu, z pytaniem o nagrywanie. */
export async function announceMeeting(app: string): Promise<void> {
  try {
    let granted = await isPermissionGranted();
    if (!granted) granted = (await requestPermission()) === "granted";
    if (granted) sendNotification({ title: "Suflera", body: `Wykryto spotkanie w ${app}. Nagrywać?` });
  } catch {
    // Bez powiadomień zostaje okno z pytaniem.
  }
  const win = getCurrentWindow();
  await win.unminimize().catch(() => undefined);
  await win.show().catch(() => undefined);
  await win.setFocus().catch(() => undefined);
}

/** Spotkanie z kalendarza, które trwa teraz: tytuł i uczestnicy. null, gdy brak albo brak dostępu. */
export function calendarMeeting(): Promise<{ title: string; attendees: Attendee[] } | null> {
  return invoke("calendar_meeting");
}
