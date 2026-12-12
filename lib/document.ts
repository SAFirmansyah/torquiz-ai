import mammoth from "mammoth";
import WordExtractor from "word-extractor";
import { extractPdfText, type PdfPage } from "@/lib/pdf";

/**
 * Supported uploads: PDF (page-aware), DOCX, legacy DOC, and any UTF-8 text
 * format (TXT, MD, CSV, JSON, XML, HTML, RTF, ...). Unknown binary files are
 * rejected as unreadable rather than decoded into garbage.
 */
export type DocumentSourceType = "pdf" | "text";

export interface ExtractedDocument {
  sourceType: DocumentSourceType;
  /** Full extracted text (PDF pages joined for PDFs). */
  text: string;
  /** Present for PDFs so chunking can preserve page numbers. */
  pages?: PdfPage[];
  pageCount?: number;
  /** Original file name, useful for debugging/logging. */
  fileName: string;
}

// TODO(user): Vercel's serverless request-body limit is 4.5 MB by default;
// raise this only if you deploy somewhere with a larger limit.
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const DOC_MIME = "application/msword";

function extensionOf(fileName: string): string {
  const match = /\.([^./\\]+)$/.exec(fileName.toLowerCase());
  return match ? match[1] : "";
}

/** Heuristic: reject binaries that are not one of the handled formats. */
function looksBinary(buffer: Uint8Array): boolean {
  const sample = buffer.subarray(0, 8192);
  for (const byte of sample) {
    if (byte === 0) return true;
  }
  return false;
}

function stripHtml(text: string): string {
  return text
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, " ")
    .trim();
}

function stripRtf(text: string): string {
  return text
    .replace(/\\'[0-9a-f]{2}/gi, " ")
    .replace(/\\[a-z]+-?\d* ?/gi, " ")
    .replace(/[{}]/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

function decodeText(buffer: Uint8Array, extension: string): string {
  const raw = Buffer.from(buffer).toString("utf8");
  if (extension === "html" || extension === "htm") return stripHtml(raw);
  if (extension === "rtf") return stripRtf(raw);
  return raw;
}

async function extractDocx(buffer: Uint8Array): Promise<string> {
  const result = await mammoth.extractRawText({
    buffer: Buffer.from(buffer),
  });
  return result.value;
}

async function extractDoc(buffer: Uint8Array): Promise<string> {
  const document = await new WordExtractor().extract(Buffer.from(buffer));
  return document.getBody();
}

/**
 * Extract readable text from an uploaded document. Throws when the file is
 * binary/unsupported or contains no usable text; the API turns that into the
 * typed `unreadable` error (FR-Fallback1).
 */
export async function extractDocument(
  buffer: Uint8Array,
  fileName: string,
  mimeType = "",
): Promise<ExtractedDocument> {
  if (buffer.byteLength === 0) throw new Error("Empty file");
  if (buffer.byteLength > MAX_UPLOAD_BYTES) throw new Error("File too large");

  const extension = extensionOf(fileName);
  const type = mimeType.toLowerCase();

  if (extension === "pdf" || type === "application/pdf") {
    const pdf = await extractPdfText(buffer);
    const text = pdf.pages
      .map((page) => page.text)
      .filter((pageText) => pageText.length > 0)
      .join("\n\n");
    return {
      sourceType: "pdf",
      text,
      pages: pdf.pages,
      pageCount: pdf.pageCount,
      fileName,
    };
  }

  if (extension === "docx" || type === DOCX_MIME) {
    return {
      sourceType: "text",
      text: await extractDocx(buffer),
      fileName,
    };
  }

  if (extension === "doc" || type === DOC_MIME) {
    return {
      sourceType: "text",
      text: await extractDoc(buffer),
      fileName,
    };
  }

  if (looksBinary(buffer)) throw new Error("Unsupported binary file");

  return {
    sourceType: "text",
    text: decodeText(buffer, extension),
    fileName,
  };
}
