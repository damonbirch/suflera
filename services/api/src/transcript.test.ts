import { describe, expect, it } from "vitest";
import { transcriptToText } from "./transcript.js";

describe("transcriptToText", () => {
  it("formatuje tekst dla modelu", () => {
    const text = transcriptToText([
      { speaker: "me", start: 2, end: 3, text: "Dzień dobry." },
      { speaker: "client", start: 65, end: 66, text: "Ile to kosztuje?" },
    ]);
    expect(text).toBe("[0:02] Sprzedawca: Dzień dobry.\n[1:05] Klient: Ile to kosztuje?");
  });
});
