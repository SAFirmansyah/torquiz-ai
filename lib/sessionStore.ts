import { getRedis, SESSION_TTL_SECONDS } from "@/lib/redis";
import { toMaterialSummary } from "@/lib/materials";
import { isLanguage } from "@/lib/languages";
import type {
  Attempt,
  Language,
  MaterialSummary,
  Question,
  Session,
  SessionMaterial,
  SourceType,
  Topic,
} from "@/types";

export const SESSION_COOKIE = "tutor_session";

interface StoredSession {
  id: string;
  language: Language;
  materials: MaterialSummary[];
  activeMaterialId: string | null;
}

interface LegacySession {
  id: string;
  language?: Language;
  material?: {
    sourceType: SourceType;
    rawText: string;
    chunks: SessionMaterial["chunks"];
  } | null;
  topics?: Topic[];
  history?: Attempt[];
  questions?: Record<string, Question>;
}

function sessionKey(sessionId: string): string {
  return `tutor:session:${sessionId}`;
}

function materialKey(sessionId: string, materialId: string): string {
  return `tutor:session:${sessionId}:material:${materialId}`;
}

function isStoredSession(value: unknown): value is StoredSession {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    isLanguage(record.language) &&
    Array.isArray(record.materials) &&
    record.materials.every(
      (value) => {
        if (!value || typeof value !== "object") return false;
        const material = value as Record<string, unknown>;
        return (
          typeof material.materialId === "string" &&
          typeof material.name === "string" &&
          typeof material.createdAt === "string" &&
          typeof material.chunkCount === "number" &&
          typeof material.topicCount === "number" &&
          (material.sourceType === "pdf" ||
            material.sourceType === "text" ||
            material.sourceType === "url" ||
            material.sourceType === "image")
        );
      },
    ) &&
    (record.activeMaterialId === null ||
      typeof record.activeMaterialId === "string")
  );
}

function migrateLegacySession(
  value: unknown,
  sessionId: string,
): { session: Session; material: SessionMaterial | null } {
  if (!value || typeof value !== "object") {
    throw new Error("Stored tutor session has an invalid shape.");
  }
  const legacy = value as LegacySession;
  if (typeof legacy.id !== "string") {
    throw new Error("Stored tutor session is missing its id.");
  }
  if (!Object.prototype.hasOwnProperty.call(legacy, "material")) {
    throw new Error("Stored tutor session has an unsupported data shape.");
  }
  if (
    legacy.material !== null &&
    legacy.material !== undefined &&
    (typeof legacy.material !== "object" ||
      typeof legacy.material.rawText !== "string" ||
      !Array.isArray(legacy.material.chunks) ||
      !(
        legacy.material.sourceType === "pdf" ||
        legacy.material.sourceType === "text" ||
        legacy.material.sourceType === "url" ||
        legacy.material.sourceType === "image"
      ))
  ) {
    throw new Error("Stored tutor material has an invalid shape.");
  }
  if (
    (legacy.topics !== undefined && !Array.isArray(legacy.topics)) ||
    (legacy.history !== undefined && !Array.isArray(legacy.history)) ||
    (legacy.questions !== undefined &&
      (!legacy.questions || typeof legacy.questions !== "object"))
  ) {
    throw new Error("Stored tutor history has an invalid shape.");
  }

  let material: SessionMaterial | null = null;
  if (legacy.material) {
    const materialId = crypto.randomUUID();
    const topics = (legacy.topics ?? []).map((topic) => ({
      ...topic,
      materialId,
    }));
    const questions = Object.fromEntries(
      Object.entries(legacy.questions ?? {}).map(([id, question]) => [
        id,
        { ...question, materialId },
      ]),
    );
    const history = (legacy.history ?? []).map((attempt) => ({
      ...attempt,
      materialId,
    }));
    material = {
      id: materialId,
      name: "Previous material",
      createdAt: new Date().toISOString(),
      sourceType: legacy.material.sourceType,
      rawText: legacy.material.rawText,
      chunks: legacy.material.chunks,
      topics,
      questions,
      history,
    };
  }

  return {
    session: {
      id: sessionId,
      language: isLanguage(legacy.language) ? legacy.language : "en",
      materials: material ? [toMaterialSummary(material)] : [],
      activeMaterialId: material?.id ?? null,
    },
    material,
  };
}

export function createSession(id: string): Session {
  return {
    id,
    language: "en",
    materials: [],
    activeMaterialId: null,
  };
}

/**
 * Read a session from Redis, creating and storing a fresh empty one when the
 * key is missing. The returned object is a plain deserialized value: callers
 * MUST `await saveSession(session)` after mutating it.
 */
export async function getOrCreateSession(sessionId: string): Promise<Session> {
  const redis = getRedis();
  const existing = await redis.get<unknown>(sessionKey(sessionId));
  if (existing && isStoredSession(existing)) {
    if (existing.id !== sessionId) {
      throw new Error("Stored tutor session id does not match its key.");
    }
    const refreshed = await Promise.all([
      redis.expire(sessionKey(sessionId), SESSION_TTL_SECONDS),
      ...existing.materials.map((material) =>
        redis.expire(
          materialKey(sessionId, material.materialId),
          SESSION_TTL_SECONDS,
        ),
      ),
    ]);
    if (refreshed.some((result) => result === 0)) {
      throw new Error(`Stored data is incomplete for session ${sessionId}.`);
    }
    return {
      id: existing.id,
      language: existing.language,
      materials: existing.materials,
      activeMaterialId: existing.activeMaterialId,
    };
  }
  if (existing) {
    const migrated = migrateLegacySession(existing, sessionId);
    if (migrated.material) {
      await redis.set(
        materialKey(sessionId, migrated.material.id),
        migrated.material,
        {
        ex: SESSION_TTL_SECONDS,
        },
      );
    }
    await saveSession(migrated.session);
    return migrated.session;
  }

  const session = createSession(sessionId);
  await saveSession(session);
  return session;
}

/** Persist the lightweight session index and refresh its TTL. */
export async function saveSession(session: Session): Promise<void> {
  const redis = getRedis();
  const key = sessionKey(session.id);
  const previous = await redis.get<unknown>(key);
  const previousIds = isStoredSession(previous)
    ? previous.materials.map((material) => material.materialId)
    : [];

  const activeMaterialId = session.materials.some(
    (material) => material.materialId === session.activeMaterialId,
  )
    ? session.activeMaterialId
    : (session.materials.at(-1)?.materialId ?? null);
  session.activeMaterialId = activeMaterialId;
  await redis.set(
    key,
    {
      id: session.id,
      language: session.language,
      materials: session.materials,
      activeMaterialId,
    } satisfies StoredSession,
    {
      ex: SESSION_TTL_SECONDS,
    },
  );

  const currentIds = new Set(
    session.materials.map((material) => material.materialId),
  );
  await Promise.all(
    previousIds
      .filter((materialId) => !currentIds.has(materialId))
      .map((materialId) => redis.del(materialKey(session.id, materialId))),
  );
}

export async function getMaterial(
  session: Session,
  materialId: string,
): Promise<SessionMaterial | null> {
  if (!session.materials.some((item) => item.materialId === materialId)) {
    return null;
  }
  const material = await getRedis().get<SessionMaterial>(
    materialKey(session.id, materialId),
  );
  if (!material || material.id !== materialId) {
    throw new Error(
      `Stored material ${materialId} is missing from session ${session.id}.`,
    );
  }
  return material;
}

export async function saveMaterial(
  session: Session,
  material: SessionMaterial,
): Promise<void> {
  await getRedis().set(materialKey(session.id, material.id), material, {
    ex: SESSION_TTL_SECONDS,
  });
  const summary = toMaterialSummary(material);
  const index = session.materials.findIndex(
    (item) => item.materialId === material.id,
  );
  if (index === -1) session.materials.push(summary);
  else session.materials[index] = summary;
  await saveSession(session);
}

/** Delete the session index and every material record it references. */
export async function clearSession(sessionId: string): Promise<void> {
  const redis = getRedis();
  const existing = await redis.get<unknown>(sessionKey(sessionId));
  if (isStoredSession(existing)) {
    await Promise.all(
      existing.materials.map((material) =>
        redis.del(materialKey(sessionId, material.materialId)),
      ),
    );
  }
  await redis.del(sessionKey(sessionId));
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
