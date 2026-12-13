import { chunkPages, chunkText } from "@/lib/chunking";
import { extractDocument, MAX_UPLOAD_BYTES } from "@/lib/document";
import { isRateLimitError } from "@/lib/gemini";
import { toMaterialResponse } from "@/lib/materials";
import { ingestMaterial } from "@/lib/materialIngestion";
import { detectImageMimeType, transcribeImage } from "@/lib/ocr";
import {
  getOrCreateSession,
  getMaterial,
  getSessionId,
saveSession,
  withSessionCookie,
} from "@/lib/sessionStore";
import type {
  ApiError,
  Language,
MaterialLibraryResponse,
} from "@/types";

// Note: no `runtime` export here. `next.config.ts` enables Cache Components,
// which requires the Node.js runtime and rejects a `runtime` route config.

function isLanguage(value: unknown): value is Language {
  return value === "en" || value === "id";
}

const MAX_IMAGE_COUNT = 10;

/** GET /api/material - list materials, or load one material by materialId. */
export async function GET(request: Request): Promise<Response> {
  const sessionId = getSessionId(request);
  const session = await getOrCreateSession(sessionId);
  const respond = (body: unknown, status = 200): Response =>
    withSessionCookie(Response.json(body, { status }), sessionId, request);
  const materialId = new URL(request.url).searchParams.get("materialId");

  if (materialId) {
    const material = await getMaterial(session, materialId);
    if (!material) {
      return respond(
        {
          error: "not_found",
          message: "Material not found.",
        } satisfies ApiError,
        404,
      );
    }
    return respond(toMaterialResponse(material));
  }

  const response: MaterialLibraryResponse = {
    materials: session.materials,
    activeMaterialId: session.activeMaterialId,
    language: session.language,
  };
  return respond(response);
}

/**
 * POST /api/material
 * multipart/form-data: { file?: File[], text?: string, language?: "en" | "id" }
 */
export async function POST(request: Request): Promise<Response> {
  const sessionId = getSessionId(request);
  const session = await getOrCreateSession(sessionId);

  const respond = (body: unknown, status = 200): Response =>
    withSessionCookie(Response.json(body, { status }), sessionId, request);
  const fail = (
    error: ApiError["error"],
    message: string,
    status: number,
  ): Response => respond({ error, message } satisfies ApiError, status);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(
      "bad_request",
      "Expected multipart/form-data with a PDF file or pasted text.",
      400,
    );
  }

  const languageField = form.get("language");
  if (isLanguage(languageField)) {
    session.language = languageField;
  }
  const language = session.language;
  const nameField = form.get("name");
  const requestedName =
    typeof nameField === "string" ? nameField.trim().slice(0, 160) : "";

  const fileFields = form.getAll("file");
  const textField = form.get("text");

  let rawText: string;
  let sourceType: "pdf" | "text" | "image";
  let materialName = requestedName || "Pasted notes";
  let draftChunks: ReturnType<typeof chunkText>;
  let pageCount: number | undefined;

  if (fileFields.some((field) => !(field instanceof File))) {
    return fail("bad_request", "Upload fields must contain files.", 400);
  }
  const files = fileFields.filter(
    (field): field is File => field instanceof File && field.size > 0,
  );
  const pastedText =
    typeof textField === "string" && textField.trim().length > 0
      ? textField.trim()
      : null;

  if (files.length > 0 && pastedText) {
    return fail(
      "bad_request",
      "Upload files or paste text, but not both.",
      400,
    );
  }

  if (files.length > 0) {
    materialName =
      requestedName ||
      (files.length === 1
        ? files[0].name
        : `${files[0].name} (+${files.length - 1})`);
    if (files.length > MAX_IMAGE_COUNT) {
      return fail(
        "bad_request",
        `Upload no more than ${MAX_IMAGE_COUNT} images at a time.`,
        400,
      );
    }
    if (files.reduce((total, file) => total + file.size, 0) > MAX_UPLOAD_BYTES) {
      return fail(
        "file_too_large",
        "The total upload must be under 4 MB.",
        413,
      );
    }

    let buffers: Uint8Array[];
    try {
      buffers = await Promise.all(
        files.map(async (file) => new Uint8Array(await file.arrayBuffer())),
      );
    } catch {
      return fail("unreadable", "Couldn't read the uploaded file.", 422);
    }

    const imageMimeTypes = buffers.map(detectImageMimeType);
    const hasImages = imageMimeTypes.some((mimeType) => mimeType !== null);
    if (files.length > 1 && imageMimeTypes.some((mimeType) => mimeType === null)) {
      return fail(
        "bad_request",
        "Upload one document or multiple JPEG/PNG images.",
        400,
      );
    }

    if (hasImages) {
      const pages: { page: number; text: string }[] = [];
      const failedImageIndexes: number[] = [];
      let rateLimitedCount = 0;

      for (let index = 0; index < buffers.length; index++) {
        const mimeType = imageMimeTypes[index];
        if (!mimeType) {
          failedImageIndexes.push(index + 1);
          continue;
        }
        try {
          const text = await transcribeImage(buffers[index], mimeType);
          pages.push({ page: index + 1, text });
        } catch (error) {
          failedImageIndexes.push(index + 1);
          if (isRateLimitError(error)) rateLimitedCount++;
        }
      }

      if (pages.length === 0) {
        if (rateLimitedCount === files.length) {
          return fail(
            "rate_limited",
            "Image transcription is rate limited. Try again shortly.",
            429,
          );
        }
        return fail(
          "image_unreadable",
          "Couldn't read these images clearly. Try clearer photos or paste your notes.",
          422,
        );
      }

      sourceType = "image";
      rawText = pages.map((page) => page.text).join("\n\n");
      draftChunks = chunkPages(pages);
      const result = await ingestMaterial(
        session,
        sourceType,
        rawText,
        draftChunks,
        pages.length,
        materialName,
      );
      if (!result.ok && result.error === "unreadable") {
        return fail(
          "image_unreadable",
          "Couldn't read these images clearly. Try clearer photos or paste your notes.",
          422,
        );
      }
      return result.ok
        ? respond({
            ...result.response,
            ...(failedImageIndexes.length > 0
              ? { skippedImageIndexes: failedImageIndexes }
              : {}),
          })
        : fail(result.error, result.message, result.status);
    } else {
      if (files.length > 1) {
        return fail(
          "bad_request",
          "Upload one document or multiple JPEG/PNG images.",
          400,
        );
      }
      try {
        const document = await extractDocument(
          buffers[0],
          files[0].name,
          files[0].type,
        );
        sourceType = document.sourceType;
        rawText = document.text;
        pageCount = document.pageCount;
        draftChunks =
          document.sourceType === "pdf" && document.pages
            ? chunkPages(document.pages)
            : chunkText(document.text);
      } catch {
        return fail(
          "unreadable",
          "Couldn't read this file as text. Try a text-based PDF, DOCX/DOC, TXT/MD file, or paste your notes instead.",
          422,
        );
      }
    }
  } else if (pastedText) {
    sourceType = "text";
    rawText = pastedText;
    if (!requestedName) {
      materialName =
        pastedText.split(/\r?\n/, 1)[0].trim().slice(0, 160) || "Pasted notes";
    }
    draftChunks = chunkText(pastedText);
  } else {
    return fail(
      "bad_request",
      "Provide a document, JPEG/PNG image, or pasted text.",
      400,
    );
  }

  session.language = language;
  const result = await ingestMaterial(
    session,
    sourceType,
    rawText,
    draftChunks,
    pageCount,
    materialName,
  );
  return result.ok
    ? respond(result.response)
    : fail(result.error, result.message, result.status);
}

/** PATCH /api/material - choose the active material for this session. */
export async function PATCH(request: Request): Promise<Response> {
  const sessionId = getSessionId(request);
  const session = await getOrCreateSession(sessionId);
  const respond = (body: unknown, status = 200): Response =>
    withSessionCookie(Response.json(body, { status }), sessionId, request);

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object") {
      return respond(
        { error: "bad_request", message: "Request body must be an object." } satisfies ApiError,
        400,
      );
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return respond(
      { error: "bad_request", message: "Request body must be valid JSON." } satisfies ApiError,
      400,
    );
  }

  if (typeof body.materialId !== "string" || body.materialId.length === 0) {
    return respond(
      { error: "bad_request", message: "materialId is required." } satisfies ApiError,
      400,
    );
  }
  if (
    !session.materials.some(
      (material) => material.materialId === body.materialId,
    )
  ) {
    return respond(
      { error: "not_found", message: "Material not found." } satisfies ApiError,
      404,
    );
  }

  session.activeMaterialId = body.materialId;
  await saveSession(session);
  return respond({ activeMaterialId: session.activeMaterialId });
}

/** DELETE /api/material?materialId=... - remove one material and its history. */
export async function DELETE(request: Request): Promise<Response> {
  const sessionId = getSessionId(request);
  const session = await getOrCreateSession(sessionId);
  const respond = (body: unknown, status = 200): Response =>
    withSessionCookie(Response.json(body, { status }), sessionId, request);
  const materialId = new URL(request.url).searchParams.get("materialId");

  if (!materialId) {
    return respond(
      { error: "bad_request", message: "materialId is required." } satisfies ApiError,
      400,
    );
  }
  if (
    !session.materials.some((material) => material.materialId === materialId)
  ) {
    return respond(
      { error: "not_found", message: "Material not found." } satisfies ApiError,
      404,
    );
  }

  session.materials = session.materials.filter(
    (material) => material.materialId !== materialId,
  );
  if (session.activeMaterialId === materialId) {
    session.activeMaterialId =
      session.materials.at(-1)?.materialId ?? null;
  }
  await saveSession(session);
  return respond({
    ok: true,
    activeMaterialId: session.activeMaterialId,
  });
}
