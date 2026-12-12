import type { ChunkLocation } from "@/types";

/** A chunk before it has been embedded or linked to topics. */
export interface ChunkDraft {
  id: string;
  text: string;
  location: ChunkLocation;
}

/**
 * Soft target size in characters (~300-500 tokens at ~4 chars/token).
 * TODO(user): tune chunk sizing against real material during integration.
 */
export const TARGET_CHUNK_CHARS = 1600;

/**
 * Hard upper bound for a single chunk. Never exceeded, even for one huge
 * paragraph.
 * TODO(user): tune together with TARGET_CHUNK_CHARS.
 */
export const MAX_CHUNK_CHARS = 2200;

/**
 * A trailing chunk smaller than this is merged back when it fits.
 * TODO(user): tune with TARGET_CHUNK_CHARS; too high forces bigger merges.
 */
export const MIN_CHUNK_CHARS = 1200;

function chunkId(index: number): string {
  return `chunk-${index + 1}`;
}

/** Split text into trimmed, non-empty paragraphs. */
function toParagraphs(text: string): string[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.replace(/[ \t]+/g, " ").trim())
    .filter(Boolean);
}

/** Hard-split an oversized string on word boundaries. */
function hardSplit(text: string): string[] {
  const parts: string[] = [];
  let rest = text;

  while (rest.length > MAX_CHUNK_CHARS) {
    let cut = rest.lastIndexOf(" ", MAX_CHUNK_CHARS);
    if (cut < MAX_CHUNK_CHARS / 2) cut = MAX_CHUNK_CHARS;
    const head = rest.slice(0, cut).trim();
    if (head) parts.push(head);
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);

  return parts;
}

/** Break one block into pieces that each fit under the hard maximum. */
function splitOversized(block: string): string[] {
  if (block.length <= MAX_CHUNK_CHARS) return [block];

  const sentences = block.split(/(?<=[.!?])\s+/);
  const pieces: string[] = [];
  let current = "";

  for (const sentence of sentences) {
    if (sentence.length > MAX_CHUNK_CHARS) {
      if (current) {
        pieces.push(current);
        current = "";
      }
      pieces.push(...hardSplit(sentence));
      continue;
    }
    if (current && current.length + 1 + sentence.length > MAX_CHUNK_CHARS) {
      pieces.push(current);
      current = sentence;
    } else {
      current = current ? `${current} ${sentence}` : sentence;
    }
  }
  if (current) pieces.push(current);

  return pieces;
}

/**
 * Greedily pack blocks into chunks up to the hard maximum. Never merges blocks
 * that were split into separate calls (e.g. different PDF pages).
 */
function packBlocks(blocks: string[]): string[] {
  const pieces = blocks.flatMap(splitOversized);
  const chunks: string[] = [];
  let current = "";

  for (const piece of pieces) {
    if (current && current.length + 2 + piece.length > MAX_CHUNK_CHARS) {
      chunks.push(current);
      current = piece;
    } else {
      current = current ? `${current}\n\n${piece}` : piece;
    }
  }
  if (current) chunks.push(current);

  // Avoid leaving a sliver as its own chunk.
  if (chunks.length > 1) {
    const last = chunks[chunks.length - 1];
    const previous = chunks[chunks.length - 2];
    if (
      last.length < MIN_CHUNK_CHARS &&
      previous.length + 2 + last.length <= MAX_CHUNK_CHARS
    ) {
      chunks.splice(chunks.length - 2, 2, `${previous}\n\n${last}`);
    }
  }

  return chunks;
}

/**
 * Chunk PDF pages. Each page is packed independently, so text is never merged
 * across page boundaries and every chunk keeps its 1-based page number.
 */
export function chunkPages(
  pages: { page: number; text: string }[],
): ChunkDraft[] {
  const chunks: ChunkDraft[] = [];

  for (const { page, text } of pages) {
    for (const piece of packBlocks(toParagraphs(text))) {
      chunks.push({
        id: chunkId(chunks.length),
        text: piece,
        location: { page },
      });
    }
  }

  return chunks;
}

/**
 * Chunk pasted text. Paragraphs are grouped into sections of roughly the
 * target size, then each section is packed into chunks. Every chunk records
 * its 1-based section index.
 */
export function chunkText(text: string): ChunkDraft[] {
  const paragraphs = toParagraphs(text);
  const sections: string[] = [];
  let current = "";

  for (const paragraph of paragraphs) {
    if (current && current.length + 2 + paragraph.length > TARGET_CHUNK_CHARS) {
      sections.push(current);
      current = paragraph;
    } else {
      current = current ? `${current}\n\n${paragraph}` : paragraph;
    }
  }
  if (current) sections.push(current);

  const chunks: ChunkDraft[] = [];
  sections.forEach((sectionText, index) => {
    for (const piece of packBlocks([sectionText])) {
      chunks.push({
        id: chunkId(chunks.length),
        text: piece,
        location: { section: String(index + 1) },
      });
    }
  });

  return chunks;
}
