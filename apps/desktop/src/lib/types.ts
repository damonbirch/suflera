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

export interface Settings {
  apiBaseUrl: string;
  apiKey: string;
  onboarded: boolean;
}
