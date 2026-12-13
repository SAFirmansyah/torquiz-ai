import type { ApiError } from "@/types";

export type ApiErrorCode = ApiError["error"] | "network";

const API_ERROR_CODES: ApiError["error"][] = [
  "unreadable",
  "url_unreadable",
  "file_too_large",
  "no_material",
  "not_found",
  "rate_limited",
  "citation_unavailable",
  "transcription_failed",
  "bad_request",
  "no_weak_topics",
  "internal",
];

/** Normalized error thrown by every client-side API helper. */
export class ApiRequestError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;

  constructor(code: ApiErrorCode, message: string, status = 0) {
    super(message);
    this.name = "ApiRequestError";
    this.code = code;
    this.status = status;
  }
}

async function toApiError(response: Response): Promise<ApiRequestError> {
  let code: ApiErrorCode = "internal";
  let message = `Request failed (${response.status}).`;

  try {
    const body: unknown = await response.json();
    if (body && typeof body === "object") {
      const record = body as Record<string, unknown>;
      if (
        typeof record.error === "string" &&
        (API_ERROR_CODES as string[]).includes(record.error)
      ) {
        code = record.error as ApiError["error"];
      }
      if (typeof record.message === "string" && record.message.length > 0) {
        message = record.message;
      }
    }
  } catch {
    // Non-JSON error body: keep the status-based fallback message.
  }

  return new ApiRequestError(code, message, response.status);
}

/**
 * Fetch JSON from a same-origin API route. Throws ApiRequestError for network
 * failures and non-2xx responses so callers can branch on `code`.
 */
export async function requestJson<T>(
  url: string,
  init: RequestInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { credentials: "same-origin", ...init });
  } catch {
    throw new ApiRequestError("network", "Network request failed.");
  }

  if (!response.ok) throw await toApiError(response);
  return (await response.json()) as T;
}

export function postJson<T>(url: string, body: unknown): Promise<T> {
  return requestJson<T>(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function postForm<T>(url: string, form: FormData): Promise<T> {
  return requestJson<T>(url, { method: "POST", body: form });
}
