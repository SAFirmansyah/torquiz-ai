import { extractText, getDocumentProxy } from "unpdf";

export interface PdfPage {
  /** 1-based page number. */
  page: number;
  text: string;
}

export interface PdfTextResult {
  pages: PdfPage[];
  pageCount: number;
}

/**
 * Normalize extracted PDF text: unify line endings, collapse runs of spaces and
 * blank lines, but keep paragraph breaks so chunking can split on them.
 */
function cleanPageText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Extract text from a PDF buffer, one entry per page (1-based), with whitespace
 * cleaned. Pages that contain no text are kept with an empty string so page
 * numbers stay aligned with the document.
 */
export async function extractPdfText(
  buffer: Uint8Array,
): Promise<PdfTextResult> {
  const pdf = await getDocumentProxy(buffer);
  const { text, totalPages } = await extractText(pdf, { mergePages: false });

  return {
    pages: text.map((pageText, index) => ({
      page: index + 1,
      text: cleanPageText(pageText),
    })),
    pageCount: totalPages,
  };
}
