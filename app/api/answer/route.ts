import { extractJson, generate, isRateLimitError } from "@/lib/gemini";
import { markingPrompt, type SourceChunk } from "@/lib/prompts/tutor";
import {
  getMaterial,
  getOrCreateSession,
  getSessionId,
  saveMaterial,
  withSessionCookie,
} from "@/lib/sessionStore";
import type {
  AnswerSource,
  ApiError,
  Attempt,
  Chunk,
  Citation,
  Language,
  Topic,
  TopicStatus,
} from "@/types";

// TODO(user): tune score cutoffs (70/40) if marking feels too harsh or lenient.
const CORRECT_THRESHOLD = 70;
const PARTIAL_THRESHOLD = 40;

function isLanguage(value: unknown): value is Language {
  return value === "en" || value === "id";
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

interface MarkingResult {
  score: number;
  right: string;
  missing: string;
  citation: Citation | null;
}

type MarkingOutcome =
  | { ok: true; result: MarkingResult }
  | { ok: false; score: number | null; right: string; missing: string };

/** Best-effort score recovery when the JSON body is malformed. */
function recoverScore(raw: string): number | null {
  const match = raw.match(/"score"\s*:\s*(-?\d+(?:\.\d+)?)/);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value)) return null;
  return clamp(Math.round(value), 0, 100);
}

/**
 * Returns a Citation when valid, `null` when the model gave no citation, or
 * "invalid" when a citation was given but does not trace to a source chunk.
 */
function parseCitation(
  value: unknown,
  sourceChunks: Chunk[],
): Citation | null | "invalid" {
  if (value === null || value === undefined) return null;
  if (typeof value !== "object") return "invalid";

  const record = value as Record<string, unknown>;
  const { chunkId, quote } = record;
  if (
    typeof chunkId !== "string" ||
    typeof quote !== "string" ||
    quote.trim().length === 0
  ) {
    return "invalid";
  }

  const chunk = sourceChunks.find((c) => c.id === chunkId);
  if (!chunk) return "invalid";
  // Quote must be a verbatim substring of the chunk (whitespace-normalized).
  if (!normalize(chunk.text).includes(normalize(quote))) return "invalid";

  return { chunkId, quote: quote.trim(), location: chunk.location };
}

function parseMarking(raw: string, sourceChunks: Chunk[]): MarkingOutcome {
  let value: unknown;
  try {
    value = JSON.parse(extractJson(raw));
  } catch {
    return { ok: false, score: recoverScore(raw), right: "", missing: "" };
  }

  if (!value || typeof value !== "object") {
    return { ok: false, score: recoverScore(raw), right: "", missing: "" };
  }

  const record = value as Record<string, unknown>;
  const score =
    typeof record.score === "number" && Number.isFinite(record.score)
      ? clamp(Math.round(record.score), 0, 100)
      : null;
  const right = typeof record.right === "string" ? record.right.trim() : null;
  const missing =
    typeof record.missing === "string" ? record.missing.trim() : null;
  const citation = parseCitation(record.citation, sourceChunks);

  if (score === null || right === null || missing === null || citation === "invalid") {
    return {
      ok: false,
      score,
      right: right ?? "",
      missing: missing ?? "",
    };
  }

  return { ok: true, result: { score, right, missing, citation } };
}

function computeStatus(topic: Topic, history: Attempt[]): TopicStatus {
  const total =
    topic.attempts.correct + topic.attempts.partial + topic.attempts.wrong;
  if (total === 0) return "unseen";

  // FR4.2: majority wrong/partial, OR the two most recent attempts both wrong.
  const majorityWeak =
    topic.attempts.wrong + topic.attempts.partial > topic.attempts.correct;
  const recent = history
    .filter((attempt) => attempt.topicId === topic.id)
    .slice(-2);
  const twoRecentWrong =
    recent.length === 2 && recent.every((a) => a.score < PARTIAL_THRESHOLD);

  return majorityWeak || twoRecentWrong ? "weak" : "ok";
}

/**
 * POST /api/answer
 * Body: { materialId: string, questionId: string, answerText: string, answerSource?: "typed" | "voice", language?: "en" | "id" }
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

  if (isLanguage(body.language)) {
    session.language = body.language;
  }

  const questionId = body.questionId;
  const materialId = body.materialId;
  if (typeof materialId !== "string" || materialId.length === 0) {
    return fail("bad_request", "materialId is required.", 400);
  }
  const material = await getMaterial(session, materialId);
  if (!material) {
    return fail("not_found", "Material not found.", 404);
  }
  if (typeof questionId !== "string" || questionId.length === 0) {
    return fail("bad_request", "questionId is required.", 400);
  }

  const question = material.questions[questionId];
  if (!question || question.materialId !== material.id) {
    return fail("not_found", "Question not found.", 404);
  }

  const answerText =
    typeof body.answerText === "string" ? body.answerText.trim() : "";
  if (answerText.length === 0) {
    return fail("bad_request", "answerText must not be empty.", 400);
  }

  const answerSource: AnswerSource =
    body.answerSource === "voice" ? "voice" : "typed";

  const topic = material.topics.find(
    (t) => t.id === question.topicId && t.materialId === material.id,
  );
  if (!topic) {
    return fail("not_found", "Topic for this question no longer exists.", 404);
  }

  const chunkById = new Map<string, Chunk>(
    material.chunks.map((chunk) => [chunk.id, chunk]),
  );
  const sourceChunks = question.sourceChunkIds
    .map((id) => chunkById.get(id))
    .filter((chunk): chunk is Chunk => Boolean(chunk));

  if (sourceChunks.length === 0) {
    return fail("not_found", "Source text for this question is no longer available.", 404);
  }

  const prompt = markingPrompt({
    language: session.language,
    question: question.text,
    answer: answerText,
    chunks: sourceChunks.map(
      (chunk): SourceChunk => ({ id: chunk.id, text: chunk.text }),
    ),
  });

  // FR3.5 / FR-Fallback4: retry once on unparseable or unverified output.
  // TODO(user): keep this at 2 unless Gemini's JSON output proves unreliable;
  // each extra attempt costs another generation call against the free quota.
  const MAX_MARKING_ATTEMPTS = 2;
  let finalScore: number | null = null;
  let finalRight = "";
  let finalMissing = "";
  let citation: Citation | null = null;
  let marked = false;

  for (let attempt = 0; attempt < MAX_MARKING_ATTEMPTS && !marked; attempt++) {
    let raw: string;
    try {
      raw = await generate(prompt, { json: true });
    } catch (error) {
      if (isRateLimitError(error)) {
        return fail(
          "rate_limited",
          "Marking is rate limited. Try again shortly.",
          429,
        );
      }
      return fail("internal", "Could not mark the answer.", 500);
    }

    const outcome = parseMarking(raw, sourceChunks);
    if (outcome.ok) {
      finalScore = outcome.result.score;
      finalRight = outcome.result.right;
      finalMissing = outcome.result.missing;
      citation = outcome.result.citation;
      // FR3.5: an omitted citation is retried once; a second omission is
      // accepted and shown without a citation rather than being fabricated.
      marked =
        outcome.result.citation !== null ||
        attempt === MAX_MARKING_ATTEMPTS - 1;
    } else {
      if (outcome.score !== null) finalScore = outcome.score;
      if (outcome.right) finalRight = outcome.right;
      if (outcome.missing) finalMissing = outcome.missing;
    }
  }

  const score = finalScore ?? 0;

  const attempt: Attempt = {
    questionId: question.id,
    materialId: material.id,
    topicId: question.topicId,
    answerText,
    answerSource,
    score,
    whatWasRight: finalRight,
    whatWasMissing: finalMissing,
    citation,
    timestamp: new Date().toISOString(),
  };
  material.history.push(attempt);

  // Update the running tally (FR4.1) and recompute status (FR4.2).
  if (score >= CORRECT_THRESHOLD) {
    topic.attempts.correct += 1;
  } else if (score >= PARTIAL_THRESHOLD) {
    topic.attempts.partial += 1;
  } else {
    topic.attempts.wrong += 1;
  }
  topic.status = computeStatus(topic, material.history);
  await saveMaterial(session, material);

  return respond({ attempt, topic });
}
