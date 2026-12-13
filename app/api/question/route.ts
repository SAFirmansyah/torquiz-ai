import { extractJson, generate, isRateLimitError } from "@/lib/gemini";
import {
  questionGenerationPrompt,
  QUESTION_STYLES,
  type SourceChunk,
} from "@/lib/prompts/tutor";
import {
  getMaterial,
  getOrCreateSession,
  getSessionId,
  saveMaterial,
  saveSession,
  withSessionCookie,
} from "@/lib/sessionStore";
import type { ApiError, Chunk, Language, Question, Topic } from "@/types";
import type { QuestionStyle } from "@/lib/prompts/tutor";

function isLanguage(value: unknown): value is Language {
  return value === "en" || value === "id";
}

function totalAttempts(topic: Topic): number {
  return topic.attempts.correct + topic.attempts.partial + topic.attempts.wrong;
}

/**
 * POST /api/question
 * Body: { materialId: string, topicId?: string, mode?: "normal" | "weak-practice", language?: "en" | "id" }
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
    // Every field is optional, so an empty/invalid body is treated as {}.
  }

  if (isLanguage(body.language)) {
    session.language = body.language;
    await saveSession(session);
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

  const mode = body.mode === "weak-practice" ? "weak-practice" : "normal";

  let topic: Topic | undefined;
  if (mode === "weak-practice") {
    const weakTopics = material.topics.filter((t) => t.status === "weak");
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
    topic = material.topics.find(
      (t) => t.id === body.topicId && t.materialId === material.id,
    );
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

  const priorQuestionsForTopic = Object.values(material.questions)
    .filter((q) => q.topicId === topic!.id)
    .map((q) => q.text);

  const startStyleIndex = priorQuestionsForTopic.length % QUESTION_STYLES.length;
  const styles: QuestionStyle[] = Array.from(
    { length: 5 },
    (_, index) => QUESTION_STYLES[(startStyleIndex + index) % QUESTION_STYLES.length],
  );

  let rawQuestions: string;
  try {
    rawQuestions =
      await generate(
        questionGenerationPrompt({
          language: session.language,
          topicName: topic.name,
          chunks: sourceChunks,
          styles,
          previousQuestions: priorQuestionsForTopic,
        }),
        { temperature: 0.9, json: true },
      );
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

  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJson(rawQuestions));
  } catch {
    parsed = null;
  }

  const questions: Question[] = Array.isArray(parsed)
    ? parsed
        .filter(
          (item): item is { style: QuestionStyle; text: string } =>
            Boolean(item) &&
            typeof item === "object" &&
            QUESTION_STYLES.includes(
              (item as { style?: unknown }).style as QuestionStyle,
            ) &&
            typeof (item as { text?: unknown }).text === "string" &&
            ((item as { text: string }).text.trim().length > 0),
        )
        .slice(0, 5)
        .map((item) => ({
          id: `q-${crypto.randomUUID()}`,
          materialId: material.id,
          topicId: topic!.id,
          text: item.text.trim(),
          sourceChunkIds: topic!.chunkIds,
          language: session.language,
        }))
    : [];

  if (questions.length === 0) {
    return fail("internal", "The model returned no valid questions.", 500);
  }

  for (const question of questions) {
    material.questions[question.id] = question;
  }
  await saveMaterial(session, material);

  return respond({
    questions,
    topic,
    sourceText: sourceChunks.map((chunk) => chunk.text).join("\n\n"),
  });
}
