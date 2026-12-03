// Kształt odpowiedzi serwera (services/api). Trzymaj w zgodzie z services/api/src/schema.ts.

export type Speaker = "me" | "client";

export interface TranscriptSegment {
  speaker: Speaker;
  start: number;
  end: number;
  text: string;
}

export interface MeetingTask {
  title: string;
  /** "me", "client" albo imię osoby z rozmowy. */
  owner: string;
  /** Termin słownie lub data ISO; null, gdy nie padł. */
  due: string | null;
}

export interface MeetingAnalysis {
  goal: string;
  agreements: string[];
  objections: string[];
  nextSteps: string[];
  tasks: MeetingTask[];
  email: { subject: string; body: string };
}

export interface Attendee {
  name: string | null;
  email: string;
}

export interface Meeting {
  id: string;
  title: string;
  createdAt: string;
  durationSecs: number;
  transcript: TranscriptSegment[];
  analysis: MeetingAnalysis;
  /** Uczestnicy z kalendarza (bez użytkownika); adresaci maila do klienta. */
  attendees?: Attendee[];
  /** true dla przykładowego spotkania pokazywanego przy pierwszym uruchomieniu. */
  example?: boolean;
}

export interface RecordingFiles {
  id: string;
  dir: string;
  mic_path: string;
  system_path: string;
  duration_secs: number;
}

export interface RecordingStatus {
  recording: boolean;
  id: string | null;
  elapsedSecs: number;
  micLevel: number;
  systemLevel: number;
}

/** Skąd biorą się notatki: serwer Suflery, własny klucz Claude API albo (tylko testy) Claude Code. */
export type ConnectionMode = "server" | "claude-api" | "claude-code";

export interface Settings {
  apiBaseUrl: string;
  apiKey: string;
  /** Klucz Claude API (console.anthropic.com), używany w trybie "claude-api". */
  anthropicKey?: string;
  /** Brak w starszych ustawieniach: wtedy tryb wynika z klucza (patrz connectionMode). */
  mode?: ConnectionMode;
  onboarded: boolean;
}
