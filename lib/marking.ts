import type { Chunk, Citation } from "@/types";

export interface MarkingResult {
  score: number;
  right: string;
  missing: string;
  citation: Citation;
}

export type MarkingOutcome =
  | { ok: true; result: MarkingResult }
  | { ok: false };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function parseCitation(value: unknown, sourceChunks: Chunk[]): Citation | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const record = value as Record<string, unknown>;
  const { chunkId, quote } = record;
  if (
    typeof chunkId !== "string" ||
    typeof quote !== "string" ||
    quote.trim().length === 0
  ) {
    return null;
  }

  const chunk = sourceChunks.find((candidate) => candidate.id === chunkId);
  if (!chunk || !normalize(chunk.text).includes(normalize(quote))) return null;

  return { chunkId, quote: quote.trim(), location: chunk.location };
}

export function parseMarking(
  value: unknown,
  sourceChunks: Chunk[],
): MarkingOutcome {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false };
  }

  const record = value as Record<string, unknown>;
  const score =
    typeof record.score === "number" && Number.isFinite(record.score)
      ? clamp(Math.round(record.score), 0, 100)
      : null;
  const right = typeof record.right === "string" ? record.right.trim() : null;
  const missing =
    typeof record.missing === "string" ? record.missing.trim() : null;
  const citation = parseCitation(record.citation, sourceChunks);

  if (score === null || right === null || missing === null || citation === null) {
    return { ok: false };
  }

  return { ok: true, result: { score, right, missing, citation } };
}
