import { generate, isRateLimitError } from "@/lib/gemini";
import { questionGenerationPrompt, type SourceChunk, type QuestionStyle } from "@/lib/prompts/tutor";
import {
  getOrCreateSession,
  getSessionId,
  withSessionCookie,
} from "@/lib/sessionStore";
import type { ApiError, Chunk, Language, Question, Topic } from "@/types";

function isLanguage(value: unknown): value is Language {
  return value === "en" || value === "id";
}

function totalAttempts(topic: Topic): number {
  return topic.attempts.correct + topic.attempts.partial + topic.attempts.wrong;
}

/**
 * POST /api/question
 * Body: { topicId?: string, mode?: "normal" | "weak-practice", language?: "en" | "id" }
 */
export async function POST(request: Request): Promise<Response> {
  const sessionId = getSessionId(request);
  const session = getOrCreateSession(sessionId);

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
    // Every field is optional, so an empty/invalid body is treated as {}.
  }

  if (isLanguage(body.language)) {
    session.language = body.language;
  }

  const material = session.material;
  if (!material || material.chunks.length === 0) {
    return fail(
      "no_material",
      "Upload or paste material before asking for a question.",
      400,
    );
  }

  const mode = body.mode === "weak-practice" ? "weak-practice" : "normal";

  let topic: Topic | undefined;
  if (mode === "weak-practice") {
    const weakTopics = session.topics.filter((t) => t.status === "weak");
    if (weakTopics.length === 0) {
      return fail(
        "no_weak_topics",
        "There are no weak topics to practise yet.",
        409,
      );
    }
    // Deterministic pick: fewest attempts first, then topic id.
    topic = [...weakTopics].sort(
      (a, b) => totalAttempts(a) - totalAttempts(b) || a.id.localeCompare(b.id),
    )[0];
  } else {
    if (typeof body.topicId !== "string" || body.topicId.length === 0) {
      return fail(
        "bad_request",
        "topicId is required for normal mode.",
        400,
      );
    }
    topic = session.topics.find((t) => t.id === body.topicId);
    if (!topic) {
      return fail("not_found", "Topic not found.", 404);
    }
  }

  const chunkById = new Map<string, Chunk>(
    material.chunks.map((chunk) => [chunk.id, chunk]),
  );
  const sourceChunks: SourceChunk[] = topic.chunkIds
    .map((id) => chunkById.get(id))
    .filter((chunk): chunk is Chunk => Boolean(chunk))
    .map((chunk) => ({ id: chunk.id, text: chunk.text }));

  if (sourceChunks.length === 0) {
    return fail(
      "not_found",
      "No source text is linked to this topic.",
      404,
    );
  }

  const priorQuestionsForTopic = Object.values(session.questions)
    .filter((q) => q.topicId === topic!.id)
    .map((q) => q.text);

  const STYLES: QuestionStyle[] = ["why", "what-if", "explain", "spot-mistake"];
  const style = STYLES[priorQuestionsForTopic.length % STYLES.length];

  let questionText: string;
  try {
    questionText = (
      await generate(
        questionGenerationPrompt({
          language: session.language,
          topicName: topic.name,
          chunks: sourceChunks, 
          style,
          previousQuestions: priorQuestionsForTopic.slice(-5),
        }),
        { temperature: 0.9 },
      )
    ).trim();
  } catch (error) {
    if (isRateLimitError(error)) {
      return fail(
        "rate_limited",
        "Question generation is rate limited. Try again shortly.",
        429,
      );
    }
    return fail("internal", "Could not generate a question.", 500);
  }

  if (questionText.length === 0) {
    return fail("internal", "The model returned an empty question.", 500);
  }

  const question: Question = {
    id: `q-${crypto.randomUUID()}`,
    topicId: topic.id,
    text: questionText,
    sourceChunkIds: topic.chunkIds,
    language: session.language,
  };
  session.questions[question.id] = question;

  return respond({ question, topic });
}
