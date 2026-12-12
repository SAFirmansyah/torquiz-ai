import type { ChunkLocation } from "@/types";
import type { Copy } from "./copy";

/** Human-readable page/section reference for a citation location. */
export function formatLocation(
  location: ChunkLocation,
  copy: Copy,
): string | null {
  const parts: string[] = [];
  if (typeof location.page === "number") {
    parts.push(`${copy.page} ${location.page}`);
  }
  if (location.section) {
    parts.push(`${copy.section} ${location.section}`);
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}
