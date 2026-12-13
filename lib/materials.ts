import type {
  MaterialResponse,
  MaterialSummary,
  SessionMaterial,
} from "@/types";

export function toMaterialSummary(material: SessionMaterial): MaterialSummary {
  return {
    materialId: material.id,
    name: material.name,
    sourceType: material.sourceType,
    createdAt: material.createdAt,
    chunkCount: material.chunks.length,
    topicCount: material.topics.length,
  };
}

export function toMaterialResponse(
  material: SessionMaterial,
): MaterialResponse {
  const questionTopicIds = new Set(
    Object.values(material.questions).map((question) => question.topicId),
  );
  const chunksById = new Map(
    material.chunks.map((chunk) => [chunk.id, chunk]),
  );
  const sourceTextByTopic: Record<string, string> = {};

  for (const topic of material.topics) {
    if (!questionTopicIds.has(topic.id)) continue;
    sourceTextByTopic[topic.id] = topic.chunkIds
      .map((chunkId) => chunksById.get(chunkId)?.text)
      .filter((text): text is string => Boolean(text))
      .join("\n\n");
  }

  return {
    materialId: material.id,
    name: material.name,
    createdAt: material.createdAt,
    sourceType: material.sourceType,
    topics: material.topics,
    chunkCount: material.chunks.length,
    ...(material.pageCount != null ? { pageCount: material.pageCount } : {}),
    questions: Object.values(material.questions),
    history: material.history,
    sourceTextByTopic,
  };
}
