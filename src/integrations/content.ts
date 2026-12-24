// The portal's own content API (worker/): the home page's services and news,
// and managing them. Always at /api/v1 on the portal's origin, so no CORS and
// no entry in config.json's apis.

import { ApiError, readApiError } from "@team6083/ui";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useAuth } from "react-oidc-context";
import type { z } from "zod";

import {
  AdminNewsListSchema,
  AdminNewsSchema,
  AdminServicesSchema,
  MeSchema,
  NewsResponseSchema,
  ServicesResponseSchema,
  type AdminNews,
  type AdminServices,
  type Me,
  type NewsInput,
  type NewsPatch,
  type NewsResponse,
  type ServicesDocument,
  type ServicesResponse,
} from "../content-schema";
import {
  UnexpectedResponseError,
  useTokenSource,
  type TokenSource,
} from "./api";

export const API_BASE = "/api/v1";

type Options = { body?: unknown; ifMatch?: string; signal?: AbortSignal; cache?: RequestCache };
type Result<T> = { data: T; etag: string | null };

/**
 * Calls the content API, with the token when signed in. On 401 it renews the
 * token once and retries; a second 401 is an ApiError, not a new sign-in.
 */
async function request<S extends z.ZodType>(
  method: string,
  path: string,
  tokens: TokenSource,
  schema: S | undefined,
  { body, ifMatch, signal, cache }: Options = {},
): Promise<Result<z.infer<S>>> {
  const send = async (token: string | undefined) => {
    try {
      return await fetch(`${API_BASE}${path}`, {
        method,
        signal,
        ...(cache && { cache }),
        headers: {
          Accept: "application/json",
          ...(token && { Authorization: `Bearer ${token}` }),
          ...(body !== undefined && { "Content-Type": "application/json" }),
          ...(ifMatch && { "If-Match": ifMatch }),
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new ApiError(0, "network_error", "The API could not be reached");
    }
  };

  const token = tokens.token();
  let response = await send(token);
  if (response.status === 401 && token) {
    let renewed: string | undefined;
    try {
      renewed = await tokens.renew();
    } catch {
      renewed = undefined;
    }
    if (renewed) response = await send(renewed);
  }
  if (!response.ok) throw await readApiError(response);
  const etag = response.headers.get("ETag");
  if (!schema || response.status === 204)
    return { data: undefined as z.infer<S>, etag };
  let raw: unknown;
  try {
    raw = await response.json();
  } catch {
    throw new UnexpectedResponseError("the body is not JSON");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new UnexpectedResponseError(parsed.error.message);
  return { data: parsed.data, etag };
}

// ---- The home page ----

const STORAGE_PREFIX = "portal.content.";

/**
 * Where the last copy is kept: a visitor's in localStorage; a signed-in
 * person's in sessionStorage, with the session itself (src/auth.tsx), so what
 * they may see doesn't outlive the tab however the session ends.
 */
const storageFor = (sub: string | undefined) => (sub ? window.sessionStorage : window.localStorage);

/** v2: a copy from before Lucide icon names would show the wrong icons. */
const storageKey = (kind: string, sub: string | undefined) =>
  `${STORAGE_PREFIX}v2.${kind}.${sub ?? "anonymous"}`;

function readStored<S extends z.ZodType>(
  storage: Storage,
  key: string,
  schema: S,
): z.infer<S> | undefined {
  try {
    const raw = storage.getItem(key);
    if (raw === null) return undefined;
    const parsed = schema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

function store(storage: Storage, key: string, value: unknown) {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: the page still works, just without the fallback.
  }
}

/** Forgets every stored copy, so the next person on this browser doesn't see them (on sign-out). */
export function clearStoredContent() {
  for (const storage of [window.localStorage, window.sessionStorage]) {
    try {
      for (const key of Object.keys(storage)) {
        if (key.startsWith(STORAGE_PREFIX)) storage.removeItem(key);
      }
    } catch {
      // Nothing stored, then.
    }
  }
}

/**
 * Until when the home page asks past the browser's cache: the signed-in copy
 * may be kept for 5 minutes (worker/app.ts), and whoever just saved a change
 * should see it at once.
 */
let revalidateUntil = 0;
const SIGNED_IN_MAX_AGE_MS = 5 * 60_000;

/** Call after saving content: the next home-page loads skip the browser's cache. */
export function contentChanged() {
  revalidateUntil = Date.now() + SIGNED_IN_MAX_AGE_MS;
}

const HOME = {
  // icons=lucide: without it the API gives the names pages had before Lucide's.
  // It also keeps the browser from answering with a copy cached back then.
  services: { path: "/services?icons=lucide", schema: ServicesResponseSchema },
  news: { path: "/news", schema: NewsResponseSchema },
} as const;

type HomeData = { services: ServicesResponse; news: NewsResponse };

/**
 * What the home page shows from the API: what this person may see, with the
 * token when signed in. While loading, or when the API fails (or turns us
 * away with 429), it shows the last copy that loaded, kept per person.
 */
export function useHomeContent<K extends keyof HomeData>(kind: K) {
  const sub = useAuth().user?.profile.sub;
  const tokens = useTokenSource();
  const { path, schema } = HOME[kind];
  const key = storageKey(kind, sub);
  const storage = storageFor(sub);
  const query = useQuery({
    queryKey: ["content", kind, sub ?? "anonymous"],
    queryFn: async ({ signal }) => {
      const cache = Date.now() < revalidateUntil ? "no-cache" : undefined;
      const { data } = await request("GET", path, tokens, schema, { signal, cache });
      store(storage, key, data);
      return data as HomeData[K];
    },
  });
  const stored = useMemo(
    () => readStored(storage, key, schema) as HomeData[K] | undefined,
    [storage, key, schema],
  );
  return {
    data: query.data ?? stored,
    /** Showing the stored copy because the API failed. */
    stale: query.isError && stored !== undefined,
    isPending: query.isPending && stored === undefined,
    isError: query.isError && stored === undefined,
    error: query.error,
    refetch: query.refetch,
  };
}

// ---- Managing ----

/** Who the API takes the signed-in user for; only fetched when signed in. */
export function useMe() {
  const sub = useAuth().user?.profile.sub;
  const tokens = useTokenSource();
  return useQuery<Me>({
    queryKey: ["me", sub],
    enabled: sub !== undefined,
    queryFn: async ({ signal }) =>
      (await request("GET", "/me", tokens, MeSchema, { signal })).data,
  });
}

export type Versioned<T> = { data: T; etag: string };

/**
 * The If-Match for a services response, from the version in its body: a
 * proxy may have weakened the ETag header (Cloudflare does when it
 * compresses), and the API refuses a weak one.
 */
const versionedServices = ({ data }: Result<AdminServices>): Versioned<AdminServices> => ({
  data,
  etag: `"${data.version}"`,
});


export const adminApi = {
  services: async (
    tokens: TokenSource,
    signal?: AbortSignal,
  ): Promise<Versioned<AdminServices>> =>
    versionedServices(
      await request("GET", "/admin/services", tokens, AdminServicesSchema, {
        signal,
      }),
    ),
  saveServices: async (
    tokens: TokenSource,
    doc: ServicesDocument,
    etag: string,
  ) =>
    versionedServices(
      await request("PUT", "/admin/services?icons=lucide", tokens, AdminServicesSchema, {
        body: doc,
        ifMatch: etag,
      }),
    ),
  news: async (
    tokens: TokenSource,
    cursor: string | null,
    signal?: AbortSignal,
  ) =>
    (
      await request(
        "GET",
        `/admin/news?limit=50${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
        tokens,
        AdminNewsListSchema,
        {
          signal,
        },
      )
    ).data,
  createNews: async (
    tokens: TokenSource,
    item: NewsInput,
  ): Promise<AdminNews> =>
    (
      await request("POST", "/admin/news", tokens, AdminNewsSchema, {
        body: item,
      })
    ).data,
  updateNews: async (
    tokens: TokenSource,
    id: number,
    patch: NewsPatch,
    version: number,
  ): Promise<AdminNews> =>
    (
      await request("PATCH", `/admin/news/${id}`, tokens, AdminNewsSchema, {
        body: patch,
        ifMatch: `"${version}"`,
      })
    ).data,
  deleteNews: async (
    tokens: TokenSource,
    id: number,
    version: number,
  ): Promise<void> => {
    await request("DELETE", `/admin/news/${id}`, tokens, undefined, {
      ifMatch: `"${version}"`,
    });
  },
};
