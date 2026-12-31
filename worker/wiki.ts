// The team wiki's search (Wiki.js 3), asked for the portal's search. Wiki.js
// takes only keys it issued itself, not Keycloak's tokens, so the Worker asks
// with one system API key: every caller finds the same pages, those the key's
// groups may read.

import { z } from "zod";

import type { WikiSearchResponse } from "../src/content-schema";
import type { WikiSettings } from "./env";
import { HttpError } from "./http";
import type { Logger } from "./log";

/** How many pages one search gives; the rest are in the wiki's own search. */
export const WIKI_HITS = 5;
const TIMEOUT_MS = 5_000;

/** What is read of GET /_api/sites/{siteId}/pages/search. */
const PagesSchema = z.object({
  results: z.array(
    z.object({
      id: z.string(),
      locale: z.string(),
      path: z.string(),
      title: z.string(),
      description: z.string().nullish(),
    }),
  ),
  totalHits: z.number(),
});

/**
 * The pages that match, best first. Any failure is 503: the wiki's own 401 or
 * 403 is about the key, and passed on would look like the caller's token.
 */
export async function searchWiki(wiki: WikiSettings, query: string, log: Logger): Promise<WikiSearchResponse> {
  const params = new URLSearchParams({ query, limit: String(WIKI_HITS) });
  try {
    const response = await fetch(`${wiki.url}/_api/sites/${wiki.siteId}/pages/search?${params}`, {
      headers: { Accept: "application/json", Authorization: `Bearer ${wiki.apiKey}` },
      // Never follow one with the key.
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`the wiki answered ${response.status}`);
    const page = PagesSchema.safeParse(await response.json());
    if (!page.success) throw new Error("the wiki's answer has an unexpected shape");
    return {
      items: page.data.results.map(({ id, locale, path, title, description }) => ({
        id,
        locale,
        path,
        title,
        description: description ?? "",
      })),
      total: page.data.totalHits,
    };
  } catch (error) {
    log("error", "wiki_search_failed", { error: error instanceof Error ? `${error.name}: ${error.message}` : String(error) });
    throw new HttpError(503, "upstream_unavailable", "Couldn't search the wiki");
  }
}
