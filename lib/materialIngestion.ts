import { type ChunkDraft } from "@/lib/chunking";
import { embedBatch, extractJson, generate, isRateLimitError } from "@/lib/gemini";
import { buildTopicExtractionPrompt } from "@/lib/prompts/ingestion";
import { toMaterialResponse } from "@/lib/materials";
import { saveMaterial } from "@/lib/sessionStore";
import type {
  ApiError,
  Chunk,
  Language,
  MaterialResponse,
  Session,
  SourceType,
  Topic,
} from "@/types";

const EMBED_BATCH_SIZE = 16;
const MIN_USABLE_TEXT_CHARS = 50;
const MAX_TOPIC_ATTEMPTS = 2;

const FALLBACK_TOPIC_LABELS: Record<Language, { page: string; section: string }> = {
  en: { page: "Page", section: "Section" },
  id: { page: "Halaman", section: "Bagian" },
  ms: { page: "Halaman", section: "Bahagian" },
  hi: { page: "पृष्ठ", section: "खंड" },
  "zh-CN": { page: "第", section: "部分" },
  th: { page: "หน้า", section: "ส่วน" },
  vi: { page: "Trang", section: "Mục" },
  tl: { page: "Pahina", section: "Seksyon" },
};

interface RawTopic {
  name: string;
  chunkIds: string[];
}

export type MaterialIngestionResult =
  | { ok: true; response: MaterialResponse }
  | {
      ok: false;
      error: ApiError["error"];
      message: string;
      status: number;
    };

function usableLength(text: string): number {
  return text.replace(/\s+/g, " ").trim().length;
}

function parseTopics(raw: string, validChunkIds: Set<string>): RawTopic[] | null {
  let value: unknown;
  try {
    value = JSON.parse(extractJson(raw));
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;

  const topicsRaw = (value as { topics?: unknown }).topics;
  if (!Array.isArray(topicsRaw)) return null;

  const byName = new Map<string, RawTopic>();
  for (const item of topicsRaw) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const name = typeof record.name === "string" ? record.name.trim() : "";
    if (name.length === 0) continue;

    const chunkIds = Array.isArray(record.chunkIds)
      ? [
          ...new Set(
            record.chunkIds.filter(
              (id): id is string =>
                typeof id === "string" && validChunkIds.has(id),
            ),
          ),
        ]
      : [];
    if (chunkIds.length === 0) continue;

    const key = name.toLowerCase();
    const existing = byName.get(key);
    if (existing) {
      existing.chunkIds = [...new Set([...existing.chunkIds, ...chunkIds])];
    } else {
      byName.set(key, { name, chunkIds });
    }
  }

  const topics = [...byName.values()];
  return topics.length > 0 ? topics : null;
}

function fallbackTopics(chunks: ChunkDraft[], language: Language): RawTopic[] {
  const groups = new Map<string, string[]>();

  for (const chunk of chunks) {
    const key =
      chunk.location.page != null
        ? `page:${chunk.location.page}`
        : `section:${chunk.location.section ?? "1"}`;
    const ids = groups.get(key);
    if (ids) ids.push(chunk.id);
    else groups.set(key, [chunk.id]);
  }

  return [...groups.entries()].map(([key, chunkIds]) => {
    const [kind, value] = key.split(":");
    const labels = FALLBACK_TOPIC_LABELS[language];
    const name =
      kind === "page"
        ? language === "zh-CN"
          ? `${labels.page}${value}页`
          : `${labels.page} ${value}`
        : `${labels.section} ${value}`;
    return { name, chunkIds };
  });
}

function toTopics(rawTopics: RawTopic[], materialId: string): Topic[] {
  return rawTopics.map((raw, index) => ({
    id: `${materialId}-topic-${index + 1}`,
    materialId,
    name: raw.name,
    chunkIds: raw.chunkIds,
    status: "unseen",
    attempts: { correct: 0, partial: 0, wrong: 0 },
  }));
}

export async function ingestMaterial(
  session: Session,
  sourceType: SourceType,
  rawText: string,
  draftChunks: ChunkDraft[],
  pageCount?: number,
  materialName = "Study material",
): Promise<MaterialIngestionResult> {
  if (usableLength(rawText) < MIN_USABLE_TEXT_CHARS || draftChunks.length === 0) {
    return {
      ok: false,
      error: "unreadable",
      message:
        "Couldn't read this as text. Try a text-based PDF or paste your notes instead.",
      status: 422,
    };
  }

  const embeddings: number[][] = [];
  try {
    for (let i = 0; i < draftChunks.length; i += EMBED_BATCH_SIZE) {
      const batch = draftChunks.slice(i, i + EMBED_BATCH_SIZE);
      embeddings.push(...(await embedBatch(batch.map((chunk) => chunk.text))));
    }
  } catch (error) {
    if (isRateLimitError(error)) {
      return {
        ok: false,
        error: "rate_limited",
        message: "Embedding is rate limited. Try again shortly.",
        status: 429,
      };
    }
    return {
      ok: false,
      error: "internal",
      message: "Could not embed the material.",
      status: 500,
    };
  }

  if (embeddings.length !== draftChunks.length) {
    return {
      ok: false,
      error: "internal",
      message: "Embedding returned an unexpected number of vectors.",
      status: 500,
    };
  }

  const chunks: Chunk[] = draftChunks.map((draft, index) => ({
    id: draft.id,
    text: draft.text,
    embedding: embeddings[index],
    location: draft.location,
    topicIds: [],
  }));

  const validChunkIds = new Set(chunks.map((chunk) => chunk.id));
  const prompt = buildTopicExtractionPrompt(chunks, session.language);
  let rawTopics: RawTopic[] | null = null;

  for (
    let attempt = 0;
    attempt < MAX_TOPIC_ATTEMPTS && rawTopics === null;
    attempt++
  ) {
    let raw: string;
    try {
      raw = await generate(prompt, { json: true });
    } catch (error) {
      if (isRateLimitError(error)) {
        return {
          ok: false,
          error: "rate_limited",
          message: "Topic extraction is rate limited. Try again shortly.",
          status: 429,
        };
      }
      break;
    }
    rawTopics = parseTopics(raw, validChunkIds);
  }

  const materialId = crypto.randomUUID();
  const topics = toTopics(
    rawTopics ?? fallbackTopics(draftChunks, session.language),
    materialId,
  );
  const chunkById = new Map(chunks.map((chunk) => [chunk.id, chunk]));
  for (const topic of topics) {
    for (const chunkId of topic.chunkIds) {
      chunkById.get(chunkId)?.topicIds.push(topic.id);
    }
  }

  const material = {
    id: materialId,
    name: materialName.trim().slice(0, 160) || "Study material",
    createdAt: new Date().toISOString(),
    sourceType,
    rawText,
    chunks,
    topics,
    questions: {},
    history: [],
    ...(pageCount != null ? { pageCount } : {}),
  };
  session.activeMaterialId = materialId;
  await saveMaterial(session, material);

  return {
    ok: true,
    response: toMaterialResponse(material),
  };
}
