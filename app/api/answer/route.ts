import { extractJson, generate, isRateLimitError } from "@/lib/gemini";
import { parseMarking } from "@/lib/marking";
import { markingPrompt, type SourceChunk } from "@/lib/prompts/tutor";
import { isLanguage } from "@/lib/languages";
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
  AnswerResponse,
  Attempt,
  Chunk,
  Topic,
  TopicStatus,
} from "@/types";

// TODO(user): tune score cutoffs (70/40) if marking feels too harsh or lenient.
const CORRECT_THRESHOLD = 70;
const PARTIAL_THRESHOLD = 40;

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
 * Body: { materialId: string, questionId: string, answerText: string, answerSource?: "typed" | "voice", language?: Language }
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

  // Retry once if the output or its source citation cannot be verified.
  const MAX_MARKING_ATTEMPTS = 2;
  let marking: ReturnType<typeof parseMarking> = { ok: false };

  for (let attempt = 0; attempt < MAX_MARKING_ATTEMPTS; attempt++) {
    let raw: string;
    try {
      const attemptPrompt =
        attempt === 0
          ? prompt
          : `${prompt}\n\nYour previous response did not include a verifiable citation. Return a non-null citation object with an exact sentence from the source text.`;
      raw = await generate(attemptPrompt, { json: true });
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

    try {
      marking = parseMarking(JSON.parse(extractJson(raw)), sourceChunks);
    } catch {
      marking = { ok: false };
    }

    if (marking.ok) break;
  }

  if (!marking.ok) {
    return fail(
      "citation_unavailable",
      "Could not verify a supporting quote from the study material. The answer was not saved; please try again.",
      502,
    );
  }

  const attempt: AnswerResponse["attempt"] = {
    questionId: question.id,
    materialId: material.id,
    topicId: question.topicId,
    answerText,
    answerSource,
    score: marking.result.score,
    whatWasRight: marking.result.right,
    whatWasMissing: marking.result.missing,
    citation: marking.result.citation,
    timestamp: new Date().toISOString(),
  };
  material.history.push(attempt);

  // Update the running tally (FR4.1) and recompute status (FR4.2).
  if (attempt.score >= CORRECT_THRESHOLD) {
    topic.attempts.correct += 1;
  } else if (attempt.score >= PARTIAL_THRESHOLD) {
    topic.attempts.partial += 1;
  } else {
    topic.attempts.wrong += 1;
  }
  topic.status = computeStatus(topic, material.history);
  await saveMaterial(session, material);

  return respond({ attempt, topic });
}
