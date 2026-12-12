import { chunkPages, chunkText, type ChunkDraft } from "@/lib/chunking";
import { extractDocument } from "@/lib/document";
import { embedBatch, extractJson, generate, isRateLimitError } from "@/lib/gemini";
import { buildTopicExtractionPrompt } from "@/lib/prompts/ingestion";
import {
  clearSession,
  getOrCreateSession,
  getSessionId,
  saveSession,
  withSessionCookie,
} from "@/lib/sessionStore";
import type {
  ApiError,
  Chunk,
  Language,
  MaterialResponse,
  SourceType,
  Topic,
} from "@/types";

// Note: no `runtime` export here. `next.config.ts` enables Cache Components,
// which requires the Node.js runtime and rejects a `runtime` route config.

/**
 * Maximum chunks per `embedBatch()` call (NFR3: never one embedding call per
 * chunk, but keep each request small enough to be reliable).
 * TODO(user): tune down if embedding requests hit payload/time limits.
 */
const EMBED_BATCH_SIZE = 16;

/**
 * Below this many non-whitespace characters the material is treated as
 * unreadable (e.g. a scanned/image-only PDF) and topic extraction is skipped.
 * TODO(user): tune if very short notes should be accepted.
 */
const MIN_USABLE_TEXT_CHARS = 50;

/**
 * Topic extraction is attempted at most twice (one retry for malformed JSON).
 * TODO(user): keep at 2 unless Gemini's JSON output proves unreliable; each
 * attempt costs one generation call against the free quota.
 */
const MAX_TOPIC_ATTEMPTS = 2;

interface RawTopic {
  name: string;
  chunkIds: string[];
}

function isLanguage(value: unknown): value is Language {
  return value === "en" || value === "id";
}

function usableLength(text: string): number {
  return text.replace(/\s+/g, " ").trim().length;
}

/** Validate the model's topic JSON against the chunk IDs that actually exist. */
function parseTopics(raw: string, validChunkIds: Set<string>): RawTopic[] | null {
  let value: unknown;
  try {
    value = JSON.parse(extractJson(raw));
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;

  const topicsRaw = (value as { topics?: unknown }).topics;
  if (!Array.isArray(topicsRaw)) return null;

  const byName = new Map<string, RawTopic>();
  for (const item of topicsRaw) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const name = typeof record.name === "string" ? record.name.trim() : "";
    if (name.length === 0) continue;

    const chunkIds = Array.isArray(record.chunkIds)
      ? [
          ...new Set(
            record.chunkIds.filter(
              (id): id is string =>
                typeof id === "string" && validChunkIds.has(id),
            ),
          ),
        ]
      : [];
    if (chunkIds.length === 0) continue;

    // Merge duplicate topic names instead of listing the same topic twice.
    const key = name.toLowerCase();
    const existing = byName.get(key);
    if (existing) {
      existing.chunkIds = [...new Set([...existing.chunkIds, ...chunkIds])];
    } else {
      byName.set(key, { name, chunkIds });
    }
  }

  const topics = [...byName.values()];
  return topics.length > 0 ? topics : null;
}

/**
 * Deterministic fallback when topic extraction cannot be parsed: group chunks
 * by their page (PDF) or section (pasted text) so ingestion still succeeds.
 */
function fallbackTopics(chunks: ChunkDraft[], language: Language): RawTopic[] {
  const groups = new Map<string, string[]>();

  for (const chunk of chunks) {
    const key =
      chunk.location.page != null
        ? `page:${chunk.location.page}`
        : `section:${chunk.location.section ?? "1"}`;
    const ids = groups.get(key);
    if (ids) ids.push(chunk.id);
    else groups.set(key, [chunk.id]);
  }

  return [...groups.entries()].map(([key, chunkIds]) => {
    const [kind, value] = key.split(":");
    const name =
      kind === "page"
        ? language === "id"
          ? `Halaman ${value}`
          : `Page ${value}`
        : language === "id"
          ? `Bagian ${value}`
          : `Section ${value}`;
    return { name, chunkIds };
  });
}

function toTopics(rawTopics: RawTopic[]): Topic[] {
  return rawTopics.map((raw, index) => ({
    id: `topic-${index + 1}`,
    name: raw.name,
    chunkIds: raw.chunkIds,
    status: "unseen",
    attempts: { correct: 0, partial: 0, wrong: 0 },
  }));
}

/**
 * POST /api/material
 * multipart/form-data: { file?: PDF, text?: string, language?: "en" | "id" }
 */
export async function POST(request: Request): Promise<Response> {
  const sessionId = getSessionId(request);
  const session = await getOrCreateSession(sessionId);

  const respond = (body: unknown, status = 200): Response =>
    withSessionCookie(Response.json(body, { status }), sessionId, request);
  const fail = (
    error: ApiError["error"],
    message: string,
    status: number,
  ): Response => respond({ error, message } satisfies ApiError, status);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(
      "bad_request",
      "Expected multipart/form-data with a PDF file or pasted text.",
      400,
    );
  }

  const languageField = form.get("language");
  if (isLanguage(languageField)) {
    session.language = languageField;
  }
  const language = session.language;

  const fileField = form.get("file");
  const textField = form.get("text");

  let sourceType: SourceType;
  let rawText: string;
  let draftChunks: ChunkDraft[];
  let pageCount: number | undefined;

  const file = fileField instanceof File && fileField.size > 0 ? fileField : null;
  const pastedText =
    typeof textField === "string" && textField.trim().length > 0
      ? textField.trim()
      : null;

  if (file) {
    try {
      const buffer = new Uint8Array(await file.arrayBuffer());
      const document = await extractDocument(buffer, file.name, file.type);
      sourceType = document.sourceType;
      rawText = document.text;
      pageCount = document.pageCount;
      draftChunks =
        document.sourceType === "pdf" && document.pages
          ? chunkPages(document.pages)
          : chunkText(document.text);
    } catch {
      return fail(
        "unreadable",
        "Couldn't read this file as text. Try a text-based PDF, DOCX/DOC, TXT/MD file, or paste your notes instead.",
        422,
      );
    }
  } else if (pastedText) {
    sourceType = "text";
    rawText = pastedText;
    draftChunks = chunkText(pastedText);
  } else {
    return fail(
      "bad_request",
      "Provide a PDF file or pasted text.",
      400,
    );
  }

  // FR1.8 / FR-Fallback1: no usable text -> explicit error, no topic extraction.
  if (usableLength(rawText) < MIN_USABLE_TEXT_CHARS || draftChunks.length === 0) {
    return fail(
      "unreadable",
      "Couldn't read this as text. Try a text-based PDF or paste your notes instead.",
      422,
    );
  }

  // Embed in batches (NFR3).
  const embeddings: number[][] = [];
  try {
    for (let i = 0; i < draftChunks.length; i += EMBED_BATCH_SIZE) {
      const batch = draftChunks.slice(i, i + EMBED_BATCH_SIZE);
      const vectors = await embedBatch(batch.map((chunk) => chunk.text));
      embeddings.push(...vectors);
    }
  } catch (error) {
    if (isRateLimitError(error)) {
      return fail(
        "rate_limited",
        "Embedding is rate limited. Try again shortly.",
        429,
      );
    }
    return fail("internal", "Could not embed the material.", 500);
  }

  if (embeddings.length !== draftChunks.length) {
    return fail("internal", "Embedding returned an unexpected number of vectors.", 500);
  }

  const chunks: Chunk[] = draftChunks.map((draft, index) => ({
    id: draft.id,
    text: draft.text,
    embedding: embeddings[index],
    location: draft.location,
    topicIds: [],
  }));

  // One topic-extraction generation call (retried once on bad JSON).
  const validChunkIds = new Set(chunks.map((chunk) => chunk.id));
  const prompt = buildTopicExtractionPrompt(chunks, language);
  let rawTopics: RawTopic[] | null = null;

  for (let attempt = 0; attempt < MAX_TOPIC_ATTEMPTS && rawTopics === null; attempt++) {
    let raw: string;
    try {
      raw = await generate(prompt, { json: true });
    } catch (error) {
      if (isRateLimitError(error)) {
        return fail(
          "rate_limited",
          "Topic extraction is rate limited. Try again shortly.",
          429,
        );
      }
      // Non-rate-limit failure: fall back rather than failing the upload.
      break;
    }
    rawTopics = parseTopics(raw, validChunkIds);
  }

  // Never fail ingestion just because the model's JSON was unusable.
  const topics = toTopics(rawTopics ?? fallbackTopics(chunks, language));

  const chunkById = new Map(chunks.map((chunk) => [chunk.id, chunk]));
  for (const topic of topics) {
    for (const chunkId of topic.chunkIds) {
      chunkById.get(chunkId)?.topicIds.push(topic.id);
    }
  }

  session.material = { sourceType, rawText, chunks };
  session.topics = topics;
  session.language = language;
  await saveSession(session);

  const response: MaterialResponse = {
    topics,
    chunkCount: chunks.length,
    sourceType,
    ...(pageCount != null ? { pageCount } : {}),
  };
  return respond(response);
}

/** DELETE /api/material - clear this session's material, topics and history. */
export async function DELETE(request: Request): Promise<Response> {
  const sessionId = getSessionId(request);
  await clearSession(sessionId);
  return withSessionCookie(Response.json({ ok: true }), sessionId, request);
}
