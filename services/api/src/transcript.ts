// Łączy słowa z dwóch ścieżek (mikrofon = "me", dźwięk komputera = "client") w wypowiedzi.
import type { Speaker, TranscriptSegment } from "./schema.js";

export interface Word {
  text: string;
  start: number;
  end: number;
}

/** Przerwa w sekundach, po której ta sama osoba zaczyna nową wypowiedź. */
const MAX_GAP = 1.5;

export function mergeTracks(tracks: Record<Speaker, Word[]>): TranscriptSegment[] {
  const words = (Object.entries(tracks) as [Speaker, Word[]][])
    .flatMap(([speaker, ws]) => ws.map((w) => ({ ...w, speaker })))
    .sort((a, b) => a.start - b.start);

  const segments: TranscriptSegment[] = [];
  for (const w of words) {
    const last = segments.at(-1);
    if (last && last.speaker === w.speaker && w.start - last.end <= MAX_GAP) {
      last.text += ` ${w.text}`;
      last.end = Math.max(last.end, w.end);
    } else {
      segments.push({ speaker: w.speaker, start: w.start, end: w.end, text: w.text });
    }
  }
  return segments;
}

/** Tekst dla modelu: jedna linia na wypowiedź, z czasem i mówcą. */
export function transcriptToText(segments: TranscriptSegment[]): string {
  return segments
    .map((s) => {
      const m = Math.floor(s.start / 60);
      const sec = Math.floor(s.start % 60);
      const who = s.speaker === "me" ? "Sprzedawca" : "Klient";
      return `[${m}:${String(sec).padStart(2, "0")}] ${who}: ${s.text}`;
    })
    .join("\n");
}
