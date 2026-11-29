// API Suflery: przyjmuje transkrypcję (tekst) z aplikacji, zwraca notatki i mail.
import { randomUUID } from "node:crypto";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { analyzeMeeting } from "./analyze.js";
import { MeetingRequestSchema } from "./schema.js";
import { transcriptToText } from "./transcript.js";

const apiKeys = new Set(
  (process.env.SUFLERA_API_KEYS ?? "")
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean),
);

export const app = new Hono();

app.get("/health", (c) => c.json({ ok: true }));

app.use("/v1/*", async (c, next) => {
  const key = c.req.header("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!key || !apiKeys.has(key)) return c.json({ error: "Nieprawidłowy klucz dostępu." }, 401);
  await next();
});

app.post("/v1/meetings", async (c) => {
  const parsed = MeetingRequestSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Nieprawidłowe dane spotkania (title, durationSecs, transcript)." }, 400);
  const { title, durationSecs, transcript, attendees } = parsed.data;

  try {
    const { title: suggestedTitle, ...analysis } = await analyzeMeeting(title, transcriptToText(transcript), attendees);
    return c.json({
      id: randomUUID(),
      // Domyślny tytuł z aplikacji ("Spotkanie 29 lis, 14:00") zastępujemy propozycją modelu.
      title: title.startsWith("Spotkanie ") ? suggestedTitle : title,
      createdAt: new Date().toISOString(),
      durationSecs,
      transcript,
      analysis,
    });
  } catch (e) {
    console.error(e);
    return c.json({ error: e instanceof Error ? e.message : "Błąd przetwarzania." }, 502);
  }
});

if (process.env.NODE_ENV !== "test") {
  const port = Number(process.env.PORT ?? 8787);
  serve({ fetch: app.fetch, port });
  console.log(`Suflera API na http://localhost:${port}`);
}
