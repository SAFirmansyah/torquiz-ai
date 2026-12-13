import { transcribe } from "@/lib/groq";
import { isLanguage, transcriptionLanguageCode } from "@/lib/languages";

function transcriptionFailed(message: string): Response {
  return Response.json(
    { error: "transcription_failed", message },
    { status: 422 },
  );
}

/**
 * POST /api/transcribe
 * multipart/form-data: { audio: Blob, language?: Language }
 * Returns { text } or 422 { error: "transcription_failed", message }.
 */
export async function POST(request: Request): Promise<Response> {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return transcriptionFailed(
      "Expected multipart/form-data with an audio file.",
    );
  }

  const audio = form.get("audio");
  if (!(audio instanceof Blob) || audio.size === 0) {
    return transcriptionFailed("The audio field is required.");
  }

  const languageValue = form.get("language");
  const language = isLanguage(languageValue)
    ? transcriptionLanguageCode(languageValue)
    : undefined;

  try {
    const text = (
      await transcribe(audio, language ? { language } : {})
    ).trim();
    if (text.length === 0) {
      return transcriptionFailed(
        "We couldn't hear any speech in that recording. Try again or type your answer.",
      );
    }
    return Response.json({ text });
  } catch (error) {
    console.error("Transcription failed:", error);
    return transcriptionFailed(
      "Transcription is unavailable right now. Type your answer instead.",
    );
  }
}
