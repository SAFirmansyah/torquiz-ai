import { getRedis, SESSION_TTL_SECONDS } from "@/lib/redis";
import type { Session } from "@/types";

export const SESSION_COOKIE = "tutor_session";

function sessionKey(sessionId: string): string {
  return `tutor:session:${sessionId}`;
}

export function createSession(id: string): Session {
  return {
    id,
    language: "en",
    material: null,
    topics: [],
    history: [],
    questions: {},
  };
}

/**
 * Read a session from Redis, creating and storing a fresh empty one when the
 * key is missing. The returned object is a plain deserialized value: callers
 * MUST `await saveSession(session)` after mutating it.
 */
export async function getOrCreateSession(sessionId: string): Promise<Session> {
  const existing = await getRedis().get<Session>(sessionKey(sessionId));
  if (existing) return existing;
  const session = createSession(sessionId);
  await saveSession(session);
  return session;
}

/** Persist a session and refresh its 24h TTL. */
export async function saveSession(session: Session): Promise<void> {
  await getRedis().set(sessionKey(session.id), session, {
    ex: SESSION_TTL_SECONDS,
  });
}

/** Read the session id from the request cookie, or mint a new one. */
export function getSessionId(request: Request): string {
  const cookieHeader = request.headers.get("cookie") ?? "";
  const match = cookieHeader.match(
    new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`),
  );
  return match ? decodeURIComponent(match[1]) : crypto.randomUUID();
}

/** Attach the session cookie to a response (no-op when already present). */
export function withSessionCookie(
  response: Response,
  sessionId: string,
  request: Request,
): Response {
  const cookieHeader = request.headers.get("cookie") ?? "";
  if (cookieHeader.includes(`${SESSION_COOKIE}=`)) return response;
  response.headers.append(
    "Set-Cookie",
    `${SESSION_COOKIE}=${encodeURIComponent(sessionId)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}`,
  );
  return response;
}

/** Delete the session key entirely (FR8.1). */
export async function clearSession(sessionId: string): Promise<void> {
  await getRedis().del(sessionKey(sessionId));
}
