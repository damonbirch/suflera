// Lokalny zapis spotkań i ustawień. W wersji 1.0 historia przejdzie na serwer (konto firmy),
// a klucz API do pęku kluczy systemu.
import { exampleMeeting } from "./example";
import type { Attendee, Meeting, RecordingFiles, Settings, TranscriptSegment } from "./types";

const MEETINGS_KEY = "suflera.meetings.v1";
const SETTINGS_KEY = "suflera.settings.v1";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Brak miejsca lub zablokowany storage: dane zostają tylko w pamięci do zamknięcia aplikacji.
  }
}

export function loadMeetings(): Meeting[] {
  const saved = read<Meeting[]>(MEETINGS_KEY, []);
  return saved.length > 0 ? saved : [exampleMeeting()];
}

export function saveMeetings(meetings: Meeting[]): void {
  write(
    MEETINGS_KEY,
    meetings.filter((m) => !m.example),
  );
}

export const defaultSettings: Settings = {
  apiBaseUrl: import.meta.env.VITE_SUFLERA_API_URL ?? "http://localhost:8787",
  apiKey: "",
  onboarded: false,
};

export function loadSettings(): Settings {
  return { ...defaultSettings, ...read<Partial<Settings>>(SETTINGS_KEY, {}) };
}

export function saveSettings(settings: Settings): void {
  write(SETTINGS_KEY, settings);
}

// Nagrania czekające na przetworzenie (np. serwer był niedostępny). Pliki zostają na dysku,
// więc po ponownym uruchomieniu można spróbować jeszcze raz.
const PENDING_KEY = "suflera.pending.v1";

export interface PendingRecording {
  files: RecordingFiles;
  title: string;
  createdAt: string;
  error: string | null;
  /** Gotowa transkrypcja: przy ponownej próbie nie liczymy jej drugi raz. */
  transcript?: TranscriptSegment[];
  attendees?: Attendee[];
}

export function loadPending(): PendingRecording[] {
  return read<PendingRecording[]>(PENDING_KEY, []);
}

export function savePending(pending: PendingRecording[]): void {
  write(PENDING_KEY, pending);
}
