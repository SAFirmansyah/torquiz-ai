import { extractJson, generate, isRateLimitError } from "@/lib/gemini";
import { questionTranslationPrompt } from "@/lib/prompts/tutor";
import { isLanguage } from "@/lib/languages";
import {
  getMaterial,
  getOrCreateSession,
  getSessionId,
  saveMaterial,
  saveSession,
  withSessionCookie,
} from "@/lib/sessionStore";
import type {
  ApiError,
  Question,
  QuestionTranslationResponse,
  SessionMaterial,
} from "@/types";

const TRANSLATION_BATCH_SIZE = 25;

function parseTranslations(
  raw: string,
  questions: Pick<Question, "id" | "text">[],
): Map<string, string> | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(extractJson(raw));
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;

  const expectedIds = new Set(questions.map((question) => question.id));
  const translations = new Map<string, string>();
  for (const item of parsed) {
    if (!item || typeof item !== "object") return null;
    const record = item as Record<string, unknown>;
    if (
      typeof record.id !== "string" ||
      !expectedIds.has(record.id) ||
      typeof record.text !== "string" ||
      record.text.trim().length === 0 ||
      translations.has(record.id)
    ) {
      return null;
    }
    translations.set(record.id, record.text.trim());
  }

  return translations.size === questions.length ? translations : null;
}

/** POST /api/question/translate - update saved questions to the selected language. */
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail("bad_request", "Request body must be valid JSON.", 400);
  }
  if (!body || typeof body !== "object") {
    return fail("bad_request", "Request body must be an object.", 400);
  }

  const language = (body as Record<string, unknown>).language;
  if (!isLanguage(language)) {
    return fail("bad_request", "language must be 'en' or 'id'.", 400);
  }

  const updates: {
    material: SessionMaterial;
    questions: Question[];
  }[] = [];

  for (const summary of session.materials) {
    const material = await getMaterial(session, summary.materialId);
    if (!material) {
      return fail("not_found", "Material not found.", 404);
    }

    const questionsToTranslate = Object.values(material.questions).filter(
      (question) => question.language !== language,
    );
    if (questionsToTranslate.length === 0) continue;

    const translatedText = new Map<string, string>();
    const questionsToGenerate: Pick<Question, "id" | "text">[] = [];
    for (const question of questionsToTranslate) {
      const cachedTranslation = question.translations?.[language];
      if (cachedTranslation?.trim()) {
        translatedText.set(question.id, cachedTranslation);
      } else {
        questionsToGenerate.push({
          id: question.id,
          text: question.translations?.[question.language] ?? question.text,
        });
      }
    }

    for (
      let start = 0;
      start < questionsToGenerate.length;
      start += TRANSLATION_BATCH_SIZE
    ) {
      const batch = questionsToGenerate.slice(
        start,
        start + TRANSLATION_BATCH_SIZE,
      );
      let raw: string;
      try {
        raw = await generate(
          questionTranslationPrompt(batch, language),
          { json: true },
        );
      } catch (error) {
        if (isRateLimitError(error)) {
          return fail(
            "rate_limited",
            "Question translation is rate limited. Try again shortly.",
            429,
          );
        }
        return fail("internal", "Could not translate saved questions.", 500);
      }

      const translations = parseTranslations(raw, batch);
      if (!translations) {
        return fail("internal", "Could not translate saved questions.", 500);
      }
      for (const [id, text] of translations) translatedText.set(id, text);
    }

    const updatedQuestions: Question[] = [];
    for (const question of Object.values(material.questions)) {
      if (question.language === language) {
        updatedQuestions.push(question);
        continue;
      }
      const text = translatedText.get(question.id);
      if (text === undefined) {
        return fail("internal", "Could not translate saved questions.", 500);
      }
      updatedQuestions.push({
        ...question,
        text,
        language,
        translations: {
          ...question.translations,
          [question.language]: question.text,
          [language]: text,
        },
      });
    }
    updates.push({
      material,
      questions: updatedQuestions,
    });
  }

  session.language = language;
  const questionsByMaterial: QuestionTranslationResponse["questionsByMaterial"] =
    {};
  for (const update of updates) {
    update.material.questions = Object.fromEntries(
      update.questions.map((question) => [question.id, question]),
    );
    await saveMaterial(session, update.material);
    questionsByMaterial[update.material.id] = update.questions;
  }
  if (updates.length === 0) await saveSession(session);

  return respond({ questionsByMaterial } satisfies QuestionTranslationResponse);
}
