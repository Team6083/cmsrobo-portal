import { useEffect, useState } from "react";
import { ApiError } from "@team6083/ui";
import { useQueries } from "@tanstack/react-query";
import { useAuth } from "react-oidc-context";

import { useRuntimeConfig, type SearchSourceConfig } from "../config";
import { useTokenSource } from "../integrations/api";
import { SEARCH_KINDS, type SearchKind } from "./sources";
import type { SearchPage } from "./types";

/** Long enough that typing a word asks once, not once a letter. */
const DEBOUNCE_MS = 300;

/** One letter finds nearly everything; one Chinese character is already a word. */
export const isLongEnough = (query: string) => query.length >= 2 || /[^\p{ASCII}]/u.test(query);

export type SystemSection = {
  key: string;
  source: SearchSourceConfig;
  kind: SearchKind;
  page?: SearchPage;
  failed: boolean;
};

/**
 * Asks the systems in config.json's `search`, for signed-in users only: each
 * answers with what this user may see there. One that fails doesn't hold up
 * the others, and one that turns the user away (403) is left out.
 */
export function useSystemSearch(typed: string): { sections: SystemSection[]; searching: boolean } {
  const { search: sources, apis } = useRuntimeConfig();
  const sub = useAuth().user?.profile.sub;
  const tokens = useTokenSource();
  const query = typed.trim();
  const [settled, setSettled] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(query), DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [query]);

  const kinds = sources.flatMap((source) => SEARCH_KINDS[source.type].map((kind) => ({ source, kind })));
  const wanted = sub !== undefined && isLongEnough(query);
  const current = wanted && settled === query;
  const results = useQueries({
    queries: kinds.map(({ source, kind }) => ({
      // Scoped by user, so another account never sees these results.
      queryKey: ["search", source.type, source.api, source.url, kind.label, sub, settled],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        kind.search({
          baseUrl: source.api === undefined ? window.location.origin : apis[source.api].baseUrl,
          appUrl: source.url,
          tokens,
          query: settled,
          signal,
        }),
      enabled: current,
      // Say so at once: typing on is the retry.
      retry: false,
    })),
  });

  if (!wanted || kinds.length === 0) return { sections: [], searching: false };
  // Until the typing settles, the results are those of an earlier query.
  if (!current) return { sections: [], searching: true };
  return {
    sections: kinds.flatMap(({ source, kind }, i) => {
      const { data, error } = results[i];
      if (error instanceof ApiError && error.status === 403) return [];
      const failed = error !== null;
      if (!failed && !data?.hits.length) return [];
      return [{ key: `${source.type}:${source.api}:${source.url}:${kind.label}`, source, kind, page: data, failed }];
    }),
    searching: results.some((result) => result.isPending),
  };
}
