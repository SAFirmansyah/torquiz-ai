import type { ChunkLocation, Language } from "@/types";
import { languageName } from "@/lib/languages";

/** Minimal chunk shape a prompt needs; Chunk and ChunkDraft both satisfy it. */
export interface PromptChunk {
  id: string;
  text: string;
  location: ChunkLocation;
}

/** Fixed retrieval-gate replies, per language (never generated). */
export const NOT_COVERED: Record<Language, string> = {
  en: "This isn't covered in your uploaded material.",
  id: "Ini tidak tercakup dalam materi yang kamu unggah.",
  ms: "Perkara ini tidak diliputi dalam bahan yang anda muat naik.",
  hi: "यह आपके अपलोड किए गए अध्ययन-सामग्री में शामिल नहीं है।",
  "zh-CN": "您上传的学习材料中未涵盖此内容。",
  th: "เนื้อหานี้ไม่มีอยู่ในเอกสารที่คุณอัปโหลด",
  vi: "Nội dung này không có trong tài liệu bạn đã tải lên.",
  tl: "Hindi ito saklaw ng materyal na in-upload mo.",
};

function formatLocation(location: ChunkLocation): string {
  if (location.page != null) return `page ${location.page}`;
  if (location.section) return `section ${location.section}`;
  return "unknown location";
}

/**
 * Grounded prompt for the free-form "ask anything" flow. Only the retrieved
 * chunks passed in are ever sent to the model.
 */
export function buildAskPrompt(
  questionText: string,
  chunks: PromptChunk[],
  language: Language,
): string {
  const languageLabel = languageName(language);

  const chunkBlocks = chunks
    .map(
      (chunk) =>
        `[${chunk.id}] (${formatLocation(chunk.location)})\n${chunk.text}`,
    )
    .join("\n\n");

  return `You are a tutor answering a learner's question about their uploaded material.

Answer ONLY from the provided excerpts. Do not use outside knowledge.
If the excerpts do not address the question, say so explicitly and briefly instead of guessing or answering from general knowledge.

Respond in ${languageLabel}.

Return ONLY JSON with exactly this shape:
{"answer":"...","citations":[{"chunkId":"chunk-1","quote":"exact sentence copied from that chunk"}]}

Rules:
- Every citation's chunkId must be one of the IDs below. Never invent IDs.
- Every quote must be copied verbatim from that chunk's text (exact wording, no paraphrase).
- Only cite chunks you actually used to answer.
- Keep the answer concise and in ${languageLabel}.

Question: ${questionText}

Provided excerpts:

${chunkBlocks}`;
}
