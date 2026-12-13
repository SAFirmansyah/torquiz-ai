import { GoogleGenAI } from "@google/genai";

// Keep model names in one place: swapping models during testing is a one-line
// change. Both generation models share the same free-tier quota.
// TODO(user): confirm the generation model for the demo. Alternatives:
// "gemini-3.1-flash-lite" (cheaper/faster), "gemini-3.8-flash" (higher quality).
export const GENERATION_MODEL = "gemini-3.5-flash-lite";
// TODO(user): confirm the embedding model is available on your Gemini account.
export const EMBEDDING_MODEL = "gemini-embedding-2";

let client: GoogleGenAI | null = null;

function getClient(): GoogleGenAI {
  if (client) return client;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not set");
  client = new GoogleGenAI({ apiKey });
  return client;
}

// Free-tier generation is capped at 15 RPM, so every generation call in this
// process is serialized through one promise chain. Never fan out in parallel.
let generationQueue: Promise<unknown> = Promise.resolve();

function serialize<T>(task: () => Promise<T>): Promise<T> {
  const run = generationQueue.then(task, task);
  generationQueue = run.catch(() => undefined);
  return run;
}

export interface GenerateOptions {
  /** Ask the model for JSON output. */
  json?: boolean;
  temperature?: number;
}

/** Serialized Gemini text generation. */
export async function generate(
  prompt: string,
  options: GenerateOptions = {},
): Promise<string> {
  return serialize(async () => {
    const response = await getClient().models.generateContent({
      model: GENERATION_MODEL,
      contents: prompt,
      config: {
        temperature: options.temperature ?? 0.4,
        ...(options.json ? { responseMimeType: "application/json" } : {}),
      },
    });
    return response.text ?? "";
  });
}

/** Serialized Gemini generation with one inline image input. */
export async function generateWithImage(
  prompt: string,
  image: Uint8Array,
  mimeType: string,
): Promise<string> {
  return serialize(async () => {
    const response = await getClient().models.generateContent({
      model: GENERATION_MODEL,
      contents: [
        {
          role: "user",
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType,
                data: Buffer.from(image).toString("base64"),
              },
            },
          ],
        },
      ],
      config: { temperature: 0.1 },
    });
    return response.text ?? "";
  });
}

/**
 * Embed many texts in one API call (NFR3: never one call per chunk).
 * Returns vectors in the same order as the input.
 */
export async function embedBatch(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const response = await getClient().models.embedContent({
    model: EMBEDDING_MODEL,
    // Each string must be its own Content; a plain string[] is treated by the
    // API as multiple parts of ONE content and returns a single embedding.
    contents: texts.map((text) => ({ parts: [{ text }] })),
  });
  const embeddings = response.embeddings ?? [];
  if (embeddings.length !== texts.length) {
    throw new Error(
      `embedBatch: expected ${texts.length} embeddings, got ${embeddings.length}`,
    );
  }
  return embeddings.map((embedding) => embedding.values ?? []);
}

/** Embed a single piece of text (used for free-form retrieval). */
export async function embedOne(text: string): Promise<number[]> {
  const [vector] = await embedBatch([text]);
  return vector;
}

export function isRateLimitError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const status = (error as { status?: unknown }).status;
  const message = String((error as { message?: unknown }).message ?? "");
  return status === 429 || /\b429\b|rate limit|quota/i.test(message);
}

/** Strip markdown fences the model sometimes wraps JSON in. */
export function extractJson(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : text).trim();
  const arrayStart = candidate.indexOf("[");
  const objectStart = candidate.indexOf("{");
  const arrayEnd = candidate.lastIndexOf("]");
  if (
    arrayStart !== -1 &&
    arrayEnd > arrayStart &&
    (objectStart === -1 ||
      arrayStart < objectStart ||
      objectStart === -1)
  ) {
    return candidate.slice(arrayStart, arrayEnd + 1);
  }
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace === -1) return candidate;
  return candidate.slice(firstBrace, lastBrace + 1);
}
