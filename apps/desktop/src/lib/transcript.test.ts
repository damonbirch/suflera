import { describe, expect, it } from "vitest";
import { mergeTracks } from "./transcript";

describe("mergeTracks", () => {
  it("przeplata ścieżki według czasu i skleja wypowiedzi jednej osoby", () => {
    const segs = mergeTracks({
      me: [
        { text: "Dzień dobry.", start: 0, end: 0.7 },
        { text: "Jasne.", start: 5, end: 5.4 },
      ],
      client: [
        { text: "Witam,", start: 1, end: 1.4 },
        { text: "mam pytanie.", start: 1.5, end: 2.2 },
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
});
