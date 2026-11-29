// API Suflery: przyjmuje dwie ścieżki nagrania, zwraca transkrypcję i notatki.
import { randomUUID } from "node:crypto";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { analyzeMeeting } from "./analyze.js";
import { transcribeTrack } from "./deepgram.js";
import { mergeTracks, transcriptToText } from "./transcript.js";

const apiKeys = new Set(
  (process.env.SUFLERA_API_KEYS ?? "")
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean),
);
const deepgramKey = process.env.DEEPGRAM_API_KEY ?? "";

export const app = new Hono();

app.get("/health", (c) => c.json({ ok: true }));

app.use("/v1/*", async (c, next) => {
  const key = c.req.header("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!key || !apiKeys.has(key)) return c.json({ error: "Nieprawidłowy klucz dostępu." }, 401);
  await next();
});

app.post("/v1/meetings", async (c) => {
  const form = await c.req.formData();
  const mic = form.get("mic");
  const system = form.get("system");
  if (!(mic instanceof File) || !(system instanceof File)) {
    return c.json({ error: "Brak ścieżek nagrania (mic, system)." }, 400);
  }
  const title = String(form.get("title") ?? "Spotkanie");
  const durationSecs = Number(form.get("durationSecs") ?? 0);

  try {
    const [me, client] = await Promise.all([
      transcribeTrack(await mic.arrayBuffer(), deepgramKey),
      transcribeTrack(await system.arrayBuffer(), deepgramKey),
    ]);
    const transcript = mergeTracks({ me, client });
    if (transcript.length === 0) return c.json({ error: "W nagraniu nie rozpoznano mowy." }, 422);

    const { title: suggestedTitle, ...analysis } = await analyzeMeeting(title, transcriptToText(transcript));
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
