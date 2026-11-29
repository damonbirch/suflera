// Cienka warstwa nad komendami Rust (src-tauri/src/lib.rs, upload.rs).
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { Meeting, RecordingFiles, RecordingStatus, Settings } from "./types";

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

export async function processRecording(
  files: RecordingFiles,
  title: string,
  settings: Settings,
): Promise<Meeting> {
  const result = await invoke<Omit<Meeting, "title" | "durationSecs"> & Partial<Meeting>>("process_recording", {
    request: {
      apiBaseUrl: settings.apiBaseUrl,
      apiKey: settings.apiKey,
      title,
      micPath: files.mic_path,
      systemPath: files.system_path,
      durationSecs: files.duration_secs,
    },
  });
  return { ...result, title: result.title ?? title, durationSecs: result.durationSecs ?? files.duration_secs };
}

export function onTrayToggleRecording(handler: () => void): Promise<UnlistenFn> {
  return listen("tray-toggle-recording", handler);
}

export async function openExternal(url: string): Promise<void> {
  if (isTauri()) await openUrl(url);
  else window.open(url, "_blank", "noopener");
}
