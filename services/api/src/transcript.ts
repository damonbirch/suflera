// Zamiana transkrypcji (z aplikacji, rozpoznanej lokalnie przez Whisper) na tekst dla modelu.
import type { TranscriptSegment } from "./schema.js";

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
