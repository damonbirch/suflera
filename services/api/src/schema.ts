// Kształt notatek ze spotkania. Trzymaj w zgodzie z apps/desktop/src/lib/types.ts.
import { z } from "zod";

export const MeetingAnalysisSchema = z.object({
  title: z.string().describe("Krótki tytuł spotkania, np. 'Oferta wdrożenia dla Firmy X'"),
  goal: z.string(),
  agreements: z.array(z.string()),
  objections: z.array(z.string()),
  nextSteps: z.array(z.string()),
  tasks: z.array(
    z.object({
      title: z.string(),
      owner: z.string().describe("'me' dla użytkownika, 'client' dla klienta albo imię osoby"),
      due: z.string().nullable().describe("Termin, jeśli padł w rozmowie; inaczej null"),
    }),
  ),
  email: z.object({ subject: z.string(), body: z.string() }),
});

export type MeetingAnalysis = z.infer<typeof MeetingAnalysisSchema>;

export const TranscriptSegmentSchema = z.object({
  speaker: z.enum(["me", "client"]),
  start: z.number(),
  end: z.number(),
  text: z.string(),
});
export type TranscriptSegment = z.infer<typeof TranscriptSegmentSchema>;

/** Żądanie z aplikacji: sam tekst, nagranie zostaje na komputerze. */
export const MeetingRequestSchema = z.object({
  title: z.string().min(1).max(200),
  durationSecs: z.number().nonnegative(),
  transcript: z.array(TranscriptSegmentSchema).min(1).max(20_000),
  /** Uczestnicy z kalendarza (bez sprzedawcy), jeśli spotkanie było w kalendarzu. */
  attendees: z
    .array(z.object({ name: z.string().nullable(), email: z.string() }))
    .max(200)
    .default([]),
});
