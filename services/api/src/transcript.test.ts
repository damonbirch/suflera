import { describe, expect, it } from "vitest";
import { mergeTracks, transcriptToText } from "./transcript.js";

describe("mergeTracks", () => {
  it("przeplata ścieżki według czasu i skleja słowa jednej osoby", () => {
    const segs = mergeTracks({
      me: [
        { text: "Dzień", start: 0, end: 0.3 },
        { text: "dobry.", start: 0.35, end: 0.7 },
        { text: "Jasne.", start: 5, end: 5.4 },
      ],
      client: [
        { text: "Witam,", start: 1, end: 1.4 },
        { text: "mam", start: 1.5, end: 1.7 },
        { text: "pytanie.", start: 1.75, end: 2.2 },
      ],
    });
    expect(segs.map((s) => [s.speaker, s.text])).toEqual([
      ["me", "Dzień dobry."],
      ["client", "Witam, mam pytanie."],
      ["me", "Jasne."],
    ]);
  });

  it("dzieli wypowiedź po dłuższej przerwie", () => {
    const segs = mergeTracks({
      me: [
        { text: "Raz.", start: 0, end: 0.5 },
        { text: "Dwa.", start: 3, end: 3.5 },
      ],
      client: [],
    });
    expect(segs).toHaveLength(2);
  });

  it("formatuje tekst dla modelu", () => {
    const text = transcriptToText([{ speaker: "client", start: 65, end: 66, text: "Ile to kosztuje?" }]);
    expect(text).toBe("[1:05] Klient: Ile to kosztuje?");
  });
});
