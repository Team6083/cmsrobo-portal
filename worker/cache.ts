// The unfiltered content, kept in the Cache API so D1 is read at most once per
// period per Cloudflare location, however many people ask. Each request then
// filters it for its caller. The cached copy holds who may see each item, so
// it is only ever read here and never sent as it is.
//
// The Cache API is per location and does nothing on *.workers.dev and
// Preview URLs; there every request reads D1.

/** Cache keys sit under /api/, which only the Worker answers; no route serves them. */
const KEY_PATH = "/api/__internal/cache/";

export type ContentCache = {
  get<T>(name: string, origin: string): Promise<T | undefined>;
  put(name: string, origin: string, value: unknown, seconds: number): Promise<void>;
  delete(name: string, origin: string): Promise<void>;
};

const keyOf = (name: string, origin: string) => new Request(`${origin}${KEY_PATH}${name}`);

export function cacheApi(cache: Cache): ContentCache {
  return {
    async get<T>(name: string, origin: string) {
      const hit = await cache.match(keyOf(name, origin));
      return hit ? ((await hit.json()) as T) : undefined;
    },
    async put(name, origin, value, seconds) {
      await cache.put(
        keyOf(name, origin),
        new Response(JSON.stringify(value), {
          headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${seconds}` },
        }),
      );
    },
    async delete(name, origin) {
      await cache.delete(keyOf(name, origin));
    },
  };
}

/** For tests and places without a cache. */
export const noCache: ContentCache = {
  get: async () => undefined,
  put: async () => {},
  delete: async () => {},
};

/** From the cache, else loaded and put there (without holding up the response). */
export async function cached<T>(
  cache: ContentCache,
  name: string,
  origin: string,
  seconds: number,
  load: () => Promise<T>,
  waitUntil: (promise: Promise<unknown>) => void,
): Promise<T> {
  const hit = await cache.get<T>(name, origin).catch(() => undefined);
  if (hit !== undefined) return hit;
  const value = await load();
  waitUntil(cache.put(name, origin, value, seconds).catch(() => {}));
  return value;
}
