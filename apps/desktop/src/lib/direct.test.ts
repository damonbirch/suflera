import { describe, expect, it } from "vitest";
import { ANALYSIS_SCHEMA, isAnthropicKey, isClaudeCodeKey, transcriptToText, userPrompt } from "./direct";

describe("tryb bez serwera", () => {
  it("rozpoznaje klucz Anthropic", () => {
    expect(isAnthropicKey(" sk-ant-api03-abc")).toBe(true);
    expect(isAnthropicKey("test123")).toBe(false);
    expect(isAnthropicKey("")).toBe(false);
  });

  it("rozpoznaje tryb testowy Claude Code", () => {
    expect(isClaudeCodeKey(" Claude-Code ")).toBe(true);
    expect(isClaudeCodeKey("sk-ant-x")).toBe(false);
  });

  it("buduje prompt z transkrypcji i uczestników", () => {
    const text = transcriptToText([{ speaker: "client", start: 65, end: 70, text: "Dzień dobry" }]);
    expect(text).toBe("[1:05] Klient: Dzień dobry");
    const prompt = userPrompt("Spotkanie", text, [{ name: "Anna", email: "anna@firma.pl" }]);
    expect(prompt).toContain("Anna <anna@firma.pl>");
    expect(prompt).toContain("<transcript>\n[1:05] Klient: Dzień dobry\n</transcript>");
  });

  it("schemat wymaga wszystkich pól i zamyka obiekty", () => {
    expect(ANALYSIS_SCHEMA.required).toEqual(Object.keys(ANALYSIS_SCHEMA.properties));
    expect(ANALYSIS_SCHEMA.additionalProperties).toBe(false);
    expect(ANALYSIS_SCHEMA.properties.tasks.items.additionalProperties).toBe(false);
    expect(ANALYSIS_SCHEMA.properties.email.additionalProperties).toBe(false);
  });
});
