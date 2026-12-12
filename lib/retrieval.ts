import type { Chunk } from "@/types";

/**
 * Minimum cosine similarity for a free-form question to be considered covered
 * by the uploaded material.
 * TODO(user): tune this against real material during integration.
 */
// Tuned against public/sample-material.pdf with gemini-embedding-2: in-scope
// questions scored 0.69-0.74, unrelated questions 0.49-0.55.
// TODO(user): re-tune if you change the embedding model or add very different
// material.
export const SIMILARITY_THRESHOLD = 0.6;

export interface ScoredChunk {
  chunk: Chunk;
  score: number;
}

/** Cosine similarity between two vectors. Returns 0 for mismatched/empty input. */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/** Rank chunks by cosine similarity to the query and return the best `k`. */
export function topKChunks(
  queryEmbedding: number[],
  chunks: Chunk[],
  k: number,
): ScoredChunk[] {
  return chunks
    .map((chunk) => ({
      chunk,
      score: cosineSimilarity(queryEmbedding, chunk.embedding),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(0, k));
}
