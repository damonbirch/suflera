// Tryb bez serwera: notatki liczone przez Claude wołanego prosto z aplikacji, z własnym kluczem
// Anthropic użytkownika (klucz zaczyna się od "sk-ant-"). Tylko do testów na własnym Macu:
// klientom dajemy serwer Suflery, żeby klucz nie trafiał do ich aplikacji.
// Prompt i schemat trzymaj w zgodzie z services/api/src/prompts.ts i schema.ts.
import type { Attendee, ConnectionMode, MeetingAnalysis, Settings, TranscriptSegment } from "./types";

export const isAnthropicKey = (key: string): boolean => key.trim().startsWith("sk-ant-");

/** TRYB TESTOWY, NIE DO SPRZEDAŻY: wpisanie "claude-code" w polu klucza używa Claude Code
 * zainstalowanego na tym Macu (src-tauri/src/claude_code.rs). Usunąć przed udostępnieniem klientom. */
export const CLAUDE_CODE_KEY = "claude-code";
export const isClaudeCodeKey = (key: string): boolean => key.trim().toLowerCase() === CLAUDE_CODE_KEY;

/** Tryb połączenia; starsze ustawienia bez pola mode rozpoznajemy po kluczu. */
export function connectionMode(s: Settings): ConnectionMode {
  if (s.mode) return s.mode;
  if (isClaudeCodeKey(s.apiKey)) return "claude-code";
  if (isAnthropicKey(s.apiKey)) return "claude-api";
  return "server";
}

/** Klucz Claude API z ustawień (nowe pole albo stary zapis w polu klucza Suflery). */
export function claudeApiKey(s: Settings): string {
  const key = s.anthropicKey?.trim() || (isAnthropicKey(s.apiKey) ? s.apiKey.trim() : "");
  return key;
}

export const SYSTEM_PROMPT = `Jesteś asystentem handlowca. Dostajesz transkrypcję rozmowy handlowej po polsku między sprzedawcą (użytkownikiem aplikacji) a klientem. Transkrypcja pochodzi z automatycznego rozpoznawania mowy, więc może zawierać przekręcone słowa; odczytuj je z kontekstu, a nazw własnych, których nie jesteś pewien, nie zgaduj.

Przygotuj notatki po spotkaniu:
- title: krótki tytuł spotkania (do 8 słów), np. nazwa firmy klienta i temat.
- goal: jedno lub dwa zdania o tym, czego klient chciał się dowiedzieć lub osiągnąć.
- agreements: konkretne ustalenia, na które obie strony się zgodziły.
- objections: obawy i zastrzeżenia klienta, jego słowami, bez łagodzenia.
- nextSteps: co dalej, w kolejności.
- tasks: zadania do wykonania; owner to "me" (sprzedawca), "client" albo imię osoby, która wzięła zadanie; due tylko wtedy, gdy termin padł w rozmowie.
- email: mail od sprzedawcy do klienta po spotkaniu. Uprzejmy, rzeczowy, w formie "Państwo" (chyba że w rozmowie byli na "ty"). Podziękowanie, krótkie podsumowanie ustaleń, następne kroki z terminami, bez obietnic, które nie padły. Bez podpisu z imieniem, zakończ "Pozdrawiam".

Opieraj się wyłącznie na tym, co padło w rozmowie. Jeśli czegoś nie było, zostaw pustą listę zamiast wymyślać. Pisz po polsku.`;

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

export function userPrompt(title: string, transcript: string, attendees: Attendee[] = []): string {
  const people = attendees.length
    ? `\nUczestnicy z kalendarza (poza sprzedawcą): ${attendees.map((a) => (a.name ? `${a.name} <${a.email}>` : a.email)).join(", ")}. Używaj ich imion przy zadaniach i w powitaniu maila, jeśli pasują do rozmowy.\n`
    : "";
  return `Tytuł spotkania: ${title}\n${people}\nTranskrypcja:\n<transcript>\n${transcript}\n</transcript>`;
}

const strings = { type: "array", items: { type: "string" } };

/** JSON Schema dla structured outputs (każdy obiekt: additionalProperties false, wszystkie pola wymagane). */
export const ANALYSIS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "goal", "agreements", "objections", "nextSteps", "tasks", "email"],
  properties: {
    title: { type: "string", description: "Krótki tytuł spotkania, np. 'Oferta wdrożenia dla Firmy X'" },
    goal: { type: "string" },
    agreements: strings,
    objections: strings,
    nextSteps: strings,
    tasks: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "owner", "due"],
        properties: {
          title: { type: "string" },
          owner: { type: "string", description: "'me' dla użytkownika, 'client' dla klienta albo imię osoby" },
          due: {
            anyOf: [{ type: "string" }, { type: "null" }],
            description: "Termin, jeśli padł w rozmowie; inaczej null",
          },
        },
      },
    },
    email: {
      type: "object",
      additionalProperties: false,
      required: ["subject", "body"],
      properties: { subject: { type: "string" }, body: { type: "string" } },
    },
  },
} as const;

export type DirectAnalysis = MeetingAnalysis & { title: string };
