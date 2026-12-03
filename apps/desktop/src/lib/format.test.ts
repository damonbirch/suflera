import { describe, expect, it } from "vitest";
import { formatDuration, formatElapsed, groupByDay, mailtoLink } from "./format";
import type { Meeting } from "./types";

const meeting = (id: string, createdAt: string): Meeting => ({
  id,
  title: id,
  createdAt,
  durationSecs: 60,
  transcript: [],
  analysis: { goal: "", agreements: [], objections: [], nextSteps: [], tasks: [], email: { subject: "", body: "" } },
});

describe("formatElapsed", () => {
  it("formats minutes and hours", () => {
    expect(formatElapsed(0)).toBe("0:00");
    expect(formatElapsed(767)).toBe("12:47");
    expect(formatElapsed(3725)).toBe("1:02:05");
  });
});

describe("formatDuration", () => {
  it("rounds to minutes", () => {
    expect(formatDuration(20)).toBe("< 1 min");
    expect(formatDuration(42 * 60)).toBe("42 min");
    expect(formatDuration(65 * 60)).toBe("1 h 5 min");
    expect(formatDuration(120 * 60)).toBe("2 h");
  });
});

describe("groupByDay", () => {
  it("labels today and yesterday", () => {
    const now = new Date(2026, 10, 29, 18, 0);
    const groups = groupByDay(
      [
        meeting("a", new Date(2026, 10, 29, 14, 0).toISOString()),
        meeting("b", new Date(2026, 10, 29, 10, 0).toISOString()),
        meeting("c", new Date(2026, 10, 28, 16, 0).toISOString()),
      ],
      now,
    );
    expect(groups.map((g) => [g.label, g.items.length])).toEqual([
      ["Dzisiaj", 2],
      ["Wczoraj", 1],
    ]);
  });
});

describe("mailtoLink", () => {
  it("encodes spaces as %20 and keeps newlines", () => {
    const link = mailtoLink("a@b.pl", "Podsumowanie rozmowy", "Dzień dobry,\nza");
    expect(link).toBe("mailto:a%40b.pl?subject=Podsumowanie%20rozmowy&body=Dzie%C5%84%20dobry%2C%0Aza");
  });
});
