import type { ApiError } from "@/types";

export async function POST(): Promise<Response> {
  return Response.json(
    {
      error: "deprecated",
      message: "URL-based material uploads are disabled pending testing.",
    } satisfies ApiError,
    { status: 410 },
  );
}
