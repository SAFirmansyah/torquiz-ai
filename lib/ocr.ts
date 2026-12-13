import { generateWithImage } from "@/lib/gemini";

export type SupportedImageMimeType = "image/jpeg" | "image/png";

const OCR_PROMPT =
  "Transcribe exactly what is written in this image. Preserve line breaks and meaningful structure. Do not translate. Output only the transcribed text, with no commentary or image description.";

export function detectImageMimeType(
  image: Uint8Array,
): SupportedImageMimeType | null {
  if (
    image.length >= 3 &&
    image[0] === 0xff &&
    image[1] === 0xd8 &&
    image[2] === 0xff
  ) {
    return "image/jpeg";
  }
  if (
    image.length >= 8 &&
    image[0] === 0x89 &&
    image[1] === 0x50 &&
    image[2] === 0x4e &&
    image[3] === 0x47 &&
    image[4] === 0x0d &&
    image[5] === 0x0a &&
    image[6] === 0x1a &&
    image[7] === 0x0a
  ) {
    return "image/png";
  }
  return null;
}

function isReadableTranscription(text: string): boolean {
  const content = text.trim();
  const meaningfulCharacters = (content.match(/[\p{L}\p{N}]/gu) ?? []).length;
  const nonWhitespaceCharacters = [...content].filter((character) => !/\s/u.test(character)).length;
  return meaningfulCharacters >= 5 && meaningfulCharacters / nonWhitespaceCharacters >= 0.2;
}

export async function transcribeImage(
  image: Uint8Array,
  mimeType: SupportedImageMimeType,
): Promise<string> {
  const text = (await generateWithImage(OCR_PROMPT, image, mimeType)).trim();
  if (!isReadableTranscription(text)) {
    throw new Error("The image transcription was empty or unreadable.");
  }
  return text;
}
