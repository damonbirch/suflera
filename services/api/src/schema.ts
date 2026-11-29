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

export type Speaker = "me" | "client";

export interface TranscriptSegment {
  speaker: Speaker;
  start: number;
  end: number;
  text: string;
}
