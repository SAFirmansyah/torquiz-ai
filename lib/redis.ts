import { Redis } from "@upstash/redis";

/** Sessions expire after 24h of inactivity; every save refreshes the TTL. */
export const SESSION_TTL_SECONDS = 60 * 60 * 24;

let client: Redis | null = null;

/**
 * Upstash Redis REST client. HTTP-based, so it works from Vercel serverless
 * functions without managing a persistent connection.
 */
export function getRedis(): Redis {
  if (client) return client;
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) {
    throw new Error(
      "Upstash Redis is not configured: set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN",
    );
  }
  client = new Redis({ url, token });
  return client;
}
