// Notatki i mail z transkrypcji: Claude ze strukturalnym wyjściem (zod).
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { SYSTEM_PROMPT, userPrompt } from "./prompts.js";
import { MeetingAnalysisSchema, type MeetingAnalysis } from "./schema.js";

let client: Anthropic | undefined;

export async function analyzeMeeting(
  title: string,
  transcript: string,
  attendees: { name: string | null; email: string }[] = [],
): Promise<MeetingAnalysis> {
  client ??= new Anthropic(); // czyta ANTHROPIC_API_KEY ze środowiska
  const response = await client.messages.parse({
    model: "claude-opus-5-5",
    max_tokens: 16000,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: userPrompt(title, transcript, attendees) }],
    output_config: { format: zodOutputFormat(MeetingAnalysisSchema), effort: "high" },
  });
  if (response.stop_reason === "refusal") throw new Error("Model odmówił przygotowania notatek.");
  if (response.stop_reason === "max_tokens") throw new Error("Notatki zostały ucięte (za długa odpowiedź).");
  if (!response.parsed_output) throw new Error("Model zwrócił notatki w złym formacie.");
  return response.parsed_output;
}
