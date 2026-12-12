import type { ChunkLocation, Language } from "@/types";

/** Minimal chunk shape a prompt needs; ChunkDraft and Chunk both satisfy it. */
export interface PromptChunk {
  id: string;
  text: string;
  location: ChunkLocation;
}

/**
 * Longest chunk text included per chunk in the prompt. Topic extraction only
 * needs enough of each chunk to judge what it is about.
 * TODO(user): tune if topics are too coarse for long documents.
 */
const MAX_PROMPT_CHUNK_CHARS = 1800;

function languageName(language: Language): "English" | "Indonesian" {
  return language === "id" ? "Indonesian" : "English";
}

function formatLocation(location: ChunkLocation): string {
  if (location.page != null) return `page ${location.page}`;
  if (location.section) return `section ${location.section}`;
  return "unknown location";
}

function truncate(text: string): string {
  if (text.length <= MAX_PROMPT_CHUNK_CHARS) return text;
  return `${text.slice(0, MAX_PROMPT_CHUNK_CHARS).trimEnd()}…`;
}

/**
 * Prompt for the single topic-extraction call made during ingestion. The model
 * must return `{ "topics": [{ "name": string, "chunkIds": string[] }] }`.
 */
export function buildTopicExtractionPrompt(
  chunks: PromptChunk[],
  language: Language,
): string {
  const languageLabel = languageName(language);

  const chunkBlocks = chunks
    .map(
      (chunk) =>
        `[${chunk.id}] (${formatLocation(chunk.location)})\n${truncate(chunk.text)}`,
    )
    .join("\n\n");

  return `You are organizing a learner's uploaded study material into topics.

Task: identify the distinct topics actually covered in the material below, and for each topic list the chunk IDs that support it.

Respond in ${languageLabel}. Write every topic name in ${languageLabel}.

Return ONLY JSON with exactly this shape:
{"topics":[{"name":"Topic name","chunkIds":["chunk-1","chunk-2"]}]}

Rules:
- Only include topics that are clearly evidenced in the text. Never add a topic that is not covered.
- Every chunk ID you list must be one of the IDs below. Never invent or guess IDs.
- Each topic must list at least one supporting chunk ID.
- Prefer 3-8 well-separated topics when the material supports it. For short material it is fine to return fewer.
- Do not repeat the same topic under different names.

Material chunks:

${chunkBlocks}`;
}
