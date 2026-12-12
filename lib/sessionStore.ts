import type { Session } from "@/types";

// In-memory session store. A single long-lived Node process (Render) is the
// deployment target, so a plain Map is sufficient. Stored on globalThis so it
// survives Next.js hot reloads during development.
const globalForStore = globalThis as unknown as {
  __tutorSessionStore?: Map<string, Session>;
};

export const sessionStore: Map<string, Session> =
  globalForStore.__tutorSessionStore ??
  (globalForStore.__tutorSessionStore = new Map<string, Session>());

export const SESSION_COOKIE = "tutor_session";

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

/** Get an existing session or create (and store) a fresh empty one. */
export function getOrCreateSession(sessionId: string): Session {
  let session = sessionStore.get(sessionId);
  if (!session) {
    session = createSession(sessionId);
    sessionStore.set(sessionId, session);
  }
  return session;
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
    `${SESSION_COOKIE}=${encodeURIComponent(sessionId)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`,
  );
  return response;
}

/** Clear all material, chunks, topics, questions and history for a session. */
export function clearSession(sessionId: string): void {
  const session = sessionStore.get(sessionId);
  if (!session) return;
  session.material = null;
  session.topics = [];
  session.history = [];
  session.questions = {};
}
