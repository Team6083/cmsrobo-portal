// Workers Rate Limiting: counts are per Cloudflare location and approximate.
// A request turned away here has already run the Worker, so this protects D1
// and Keycloak, not the account's daily request allowance.

import type { Env } from "./env";
import { HttpError } from "./http";

export type ReadKind = "services" | "news";

/** Taiwan gets the looser limit; everywhere else the tighter one. */
export function readLimiter(env: Env, kind: ReadKind, country: string | undefined): RateLimit {
  const taiwan = country === "TW";
  if (kind === "services") return taiwan ? env.PORTAL_RL_SERVICES_TW : env.PORTAL_RL_SERVICES_OTHER;
  return taiwan ? env.PORTAL_RL_NEWS_TW : env.PORTAL_RL_NEWS_OTHER;
}

/** The client's address as Cloudflare saw it. */
export const clientIp = (request: Request) => request.headers.get("CF-Connecting-IP") ?? "unknown";

const RETRY_AFTER_SECONDS = 60;

/** Counts this request against the key; 429 rate_limited once over the limit. */
export async function enforce(limiter: RateLimit, key: string): Promise<void> {
  const { success } = await limiter.limit({ key });
  if (!success) {
    throw new HttpError(429, "rate_limited", "Too many requests; try again in a minute", undefined, {
      "Retry-After": String(RETRY_AFTER_SECONDS),
    });
  }
}
