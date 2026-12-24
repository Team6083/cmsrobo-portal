// The portal's Worker. Static files (the SPA, config.json, version.json) are
// served by Workers static assets without running this code; only /api/*
// reaches it (assets.run_worker_first in the generated wrangler.jsonc).

import type { JWTVerifyGetKey } from "jose";

import { handle } from "./app";
import { remoteKeySource } from "./auth";
import { cacheApi } from "./cache";
import type { Env } from "./env";

/** One key source per issuer, kept for the life of the isolate. */
const keySources = new Map<string, JWTVerifyGetKey>();

function keysFor(issuer: string): JWTVerifyGetKey {
  let keys = keySources.get(issuer);
  if (!keys) {
    keys = remoteKeySource(issuer);
    keySources.set(issuer, keys);
  }
  return keys;
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (!pathname.startsWith("/api/")) {
      // Only if run_worker_first is set wider than /api/*: hand it to the static files.
      return env.ASSETS ? env.ASSETS.fetch(request) : new Response("Not found", { status: 404 });
    }
    return handle(request, env, (promise) => ctx.waitUntil(promise), {
      keysFor,
      cache: cacheApi(caches.default),
    });
  },
} satisfies ExportedHandler<Env>;
