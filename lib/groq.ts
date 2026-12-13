import Groq from "groq-sdk";

export const TRANSCRIPTION_MODEL = "whisper-large-v3-turbo";

let client: Groq | null = null;

function getClient(): Groq {
  if (client) return client;
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new Error("GROQ_API_KEY is not set");
  client = new Groq({ apiKey });
  return client;
}

export interface TranscribeOptions {
  /** Whisper's ISO-639-1 language hint, e.g. "en", "id", or "zh". */
  language?: string;
  prompt?: string;
}

/** Transcribe an audio blob with Groq Whisper. Returns trimmed text. */
export async function transcribe(
  audio: File | Blob,
  options: TranscribeOptions = {},
): Promise<string> {
  const file =
    audio instanceof File
      ? audio
      : new File([audio], "answer.webm", {
          type: audio.type || "audio/webm",
        });

  const response = await getClient().audio.transcriptions.create({
    file,
    model: TRANSCRIPTION_MODEL,
    response_format: "json",
    ...(options.language ? { language: options.language } : {}),
    ...(options.prompt ? { prompt: options.prompt } : {}),
  });

  return (response.text ?? "").trim();
}
