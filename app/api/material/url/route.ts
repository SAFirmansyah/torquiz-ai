import { chunkText } from "@/lib/chunking";
import { ingestMaterial } from "@/lib/materialIngestion";
import { extractWebpageText } from "@/lib/webpage";
import {
  getOrCreateSession,
  getSessionId,
  withSessionCookie,
} from "@/lib/sessionStore";
import type { ApiError, Language } from "@/types";

function isLanguage(value: unknown): value is Language {
  return value === "en" || value === "id";
}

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
    return fail("bad_request", "Request body must be a JSON object.", 400);
  }

  const record = body as Record<string, unknown>;
  const url = typeof record.url === "string" ? record.url.trim() : "";
  const name = typeof record.name === "string" ? record.name.trim() : "";
  if (url.length === 0 || url.length > 2048) {
    return fail("bad_request", "A valid URL is required.", 400);
  }

  let rawText: string;
  try {
    rawText = await extractWebpageText(url);
  } catch {
    return fail(
      "url_unreadable",
      "Couldn't read that page. Try pasting the text directly.",
      422,
    );
  }

  if (isLanguage(record.language)) session.language = record.language;
  const result = await ingestMaterial(
    session,
    "url",
    rawText,
    chunkText(rawText),
    undefined,
    name || new URL(url).hostname,
  );
  if (result.ok) return respond(result.response);
  if (result.error === "unreadable") {
    return fail(
      "url_unreadable",
      "Couldn't read that page. Try pasting the text directly.",
      422,
    );
  }
  return fail(result.error, result.message, result.status);
}
