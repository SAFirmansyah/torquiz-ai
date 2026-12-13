import { embedOne, extractJson, generate, isRateLimitError } from "@/lib/gemini";
import { buildAskPrompt, NOT_COVERED } from "@/lib/prompts/ask";
import { SIMILARITY_THRESHOLD, topKChunks } from "@/lib/retrieval";
import {
  getMaterial,
  getOrCreateSession,
  getSessionId,
  saveSession,
  withSessionCookie,
} from "@/lib/sessionStore";
import type { ApiError, AskResponse, Chunk, Citation, Language } from "@/types";

/**
 * Number of chunks retrieved for a free-form question.
 * TODO(user): tune together with SIMILARITY_THRESHOLD during integration.
 */
const TOP_K = 4;

function isLanguage(value: unknown): value is Language {
  return value === "en" || value === "id";
}

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

interface ParsedAnswer {
  answer: string;
  citations: Citation[];
}

/**
 * Parse the grounded answer JSON. Citations are kept only when they trace to a
 * retrieved chunk and the quote is a verbatim substring of it (NFR4).
 * Falls back to the raw text (without citations) when the JSON is unusable.
 */
function parseAnswer(raw: string, retrieved: Chunk[]): ParsedAnswer | null {
  const byId = new Map(retrieved.map((chunk) => [chunk.id, chunk]));

  let value: unknown;
  try {
    value = JSON.parse(extractJson(raw));
  } catch {
    value = null;
  }

  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const answer =
      typeof record.answer === "string" ? record.answer.trim() : "";
    if (answer.length > 0) {
      const citations: Citation[] = [];
      if (Array.isArray(record.citations)) {
        for (const item of record.citations) {
          if (!item || typeof item !== "object") continue;
          const citation = item as Record<string, unknown>;
          const chunkId = citation.chunkId;
          const quote = citation.quote;
          if (typeof chunkId !== "string" || typeof quote !== "string") {
            continue;
          }
          const chunk = byId.get(chunkId);
          const trimmedQuote = quote.trim();
          if (!chunk || trimmedQuote.length === 0) continue;
          if (!normalize(chunk.text).includes(normalize(trimmedQuote))) continue;
          citations.push({
            chunkId,
            quote: trimmedQuote,
            location: chunk.location,
          });
        }
      }
      return { answer, citations };
    }
  }

  // JSON failed: still return the model's prose, but never a fake citation.
  const fallback = raw.trim();
  return fallback.length > 0 ? { answer: fallback, citations: [] } : null;
}

/**
 * POST /api/ask
 * Body: { materialId: string, questionText: string, language?: "en" | "id" }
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

  let body: Record<string, unknown> = {};
  try {
    const parsed: unknown = await request.json();
    if (parsed && typeof parsed === "object") {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    return fail("bad_request", "Request body must be valid JSON.", 400);
  }

  const language = isLanguage(body.language) ? body.language : session.language;
  if (isLanguage(body.language) && session.language !== body.language) {
    session.language = body.language;
    await saveSession(session);
  }

  const questionText =
    typeof body.questionText === "string" ? body.questionText.trim() : "";
  if (questionText.length === 0) {
    return fail("bad_request", "questionText is required.", 400);
  }

  const materialId = body.materialId;
  if (typeof materialId !== "string" || materialId.length === 0) {
    return fail("bad_request", "materialId is required.", 400);
  }
  const material = await getMaterial(session, materialId);
  if (!material || material.chunks.length === 0) {
    return fail(
      "no_material",
      "Material not found. Choose an available material first.",
      material ? 400 : 404,
    );
  }

  let queryEmbedding: number[];
  try {
    queryEmbedding = await embedOne(questionText);
  } catch (error) {
    if (isRateLimitError(error)) {
      return fail(
        "rate_limited",
        "Embedding is rate limited. Try again shortly.",
        429,
      );
    }
    return fail("internal", "Could not process the question.", 500);
  }

  const retrieved = topKChunks(queryEmbedding, material.chunks, TOP_K);
  const bestScore = retrieved[0]?.score ?? 0;

  // FR5.2: retrieval gate runs before any generation call exists.
  if (bestScore < SIMILARITY_THRESHOLD) {
    const notCovered: AskResponse = {
      covered: false,
      answer: NOT_COVERED[language],
      citations: [],
    };
    return respond(notCovered);
  }

  const retrievedChunks = retrieved.map((entry) => entry.chunk);

  let raw: string;
  try {
    raw = await generate(
      buildAskPrompt(questionText, retrievedChunks, language),
      { json: true },
    );
  } catch (error) {
    if (isRateLimitError(error)) {
      return fail(
        "rate_limited",
        "Answering is rate limited. Try again shortly.",
        429,
      );
    }
    return fail("internal", "Could not answer the question.", 500);
  }

  const parsed = parseAnswer(raw, retrievedChunks);
  if (!parsed) {
    return fail("internal", "The model returned an empty answer.", 500);
  }

  const response: AskResponse = {
    covered: true,
    answer: parsed.answer,
    citations: parsed.citations,
  };
  return respond(response);
}
