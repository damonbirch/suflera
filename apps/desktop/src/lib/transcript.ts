// Łączy fragmenty z dwóch ścieżek (mikrofon = "me", dźwięk komputera = "client") w jedną rozmowę.
import type { Speaker, TranscriptSegment } from "./types";

export interface TrackSegment {
  start: number;
  end: number;
  text: string;
}

/** Przerwa w sekundach, po której ta sama osoba zaczyna nową wypowiedź. */
const MAX_GAP = 1.5;

export function mergeTracks(tracks: Record<Speaker, TrackSegment[]>): TranscriptSegment[] {
  const parts = (Object.entries(tracks) as [Speaker, TrackSegment[]][])
    .flatMap(([speaker, segs]) => segs.map((s) => ({ ...s, speaker })))
    .sort((a, b) => a.start - b.start);

  const out: TranscriptSegment[] = [];
  for (const p of parts) {
    const last = out.at(-1);
    if (last && last.speaker === p.speaker && p.start - last.end <= MAX_GAP) {
      last.text += ` ${p.text}`;
      last.end = Math.max(last.end, p.end);
    } else {
      out.push({ speaker: p.speaker, start: p.start, end: p.end, text: p.text });
    }
  }
  return out;
}
