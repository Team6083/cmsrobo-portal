// The team wiki's pages (Wiki.js 3), through the portal's own API: Wiki.js
// doesn't take Keycloak's tokens, so the Worker asks it (worker/wiki.ts).

import { WikiSearchResponseSchema } from "../content-schema";
import type { SearchPage, SearchRequest } from "../search/types";
import { appLink, getParsed } from "./api";

export async function searchWikiPages({ baseUrl, appUrl, tokens, query, signal }: SearchRequest): Promise<SearchPage> {
  const params = new URLSearchParams({ q: query });
  const url = new URL(`/api/v1/search/wiki?${params}`, baseUrl).href;
  const { items, total } = await getParsed(url, WikiSearchResponseSchema, tokens, signal);
  return {
    hits: items.map(({ id, locale, path, title, description }) => ({
      id,
      title,
      detail: description || path,
      href: appLink(appUrl, [locale, ...path.split("/")].map(encodeURIComponent).join("/")),
    })),
    moreHref: total > items.length ? appLink(appUrl, `_search?${params}`) : undefined,
  };
}
