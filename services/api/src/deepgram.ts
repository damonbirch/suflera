// Transkrypcja jednej ścieżki (mono WAV 16 kHz) w Deepgram, model nova-3, język polski.
import type { Word } from "./transcript.js";

interface DeepgramWord {
  word: string;
  punctuated_word?: string;
  start: number;
  end: number;
}

export async function transcribeTrack(audio: ArrayBuffer, apiKey: string): Promise<Word[]> {
  if (audio.byteLength <= 44) return []; // sam nagłówek WAV: ścieżka pusta
  const url = "https://api.deepgram.com/v1/listen?model=nova-3&language=pl&smart_format=true&punctuate=true";
  const res = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Token ${apiKey}`, "Content-Type": "audio/wav" },
    body: audio,
  });
  if (!res.ok) throw new Error(`Deepgram ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = (await res.json()) as {
    results?: { channels?: { alternatives?: { words?: DeepgramWord[] }[] }[] };
  };
  const words = data.results?.channels?.[0]?.alternatives?.[0]?.words ?? [];
  return words.map((w) => ({ text: w.punctuated_word ?? w.word, start: w.start, end: w.end }));
}
