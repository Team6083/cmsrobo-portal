import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { bearer, harness, silenceLogs, token, type Harness } from "./test/helpers";

const SITE = "0b0f7a52-7a5c-4d55-8f0e-1f2f3a4b5c6d";
const WIKI = { WIKI_URL: "https://wiki.example.test/", WIKI_SITE_ID: SITE, WIKI_API_KEY: "wiki-key" };
const found = {
  results: [
    { id: "p1", locale: "en", path: "guides/cnc", title: "CNC", description: null, tags: ["x"], highlight: "<b>cnc</b>" },
  ],
  totalHits: 7,
};

const fetchMock = vi.fn<typeof fetch>();
let h: Harness;
const search = async (q: string, claims = {}) =>
  h.call(`/api/v1/search/wiki?${new URLSearchParams({ q })}`, { headers: bearer(await token(claims)) });
const code = async (response: Response) => ((await response.json()) as { error: { code: string } }).error.code;

beforeEach(() => {
  silenceLogs();
  fetchMock.mockReset().mockImplementation(async () => Response.json(found));
  vi.stubGlobal("fetch", fetchMock);
  h = harness(WIKI);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("GET /search/wiki", () => {
  it("asks the wiki with the Worker's key and gives only what the search shows", async () => {
    const response = await search(" cnc & co ");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(await response.json()).toEqual({
      items: [{ id: "p1", locale: "en", path: "guides/cnc", title: "CNC", description: "" }],
      total: 7,
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`https://wiki.example.test/_api/sites/${SITE}/pages/search?query=cnc+%26+co&limit=5`);
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer wiki-key");
    expect(h.limiters.PORTAL_RL_SEARCH.calls).toEqual([{ key: "user-1" }]);
  });

  it("asks once for the same words, whoever types them", async () => {
    await search("cnc");
    expect((await search("cnc", { sub: "user-2" })).status).toBe(200);
    expect(fetchMock).toHaveBeenCalledOnce();
    await search("laser");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("is for members only, even for what is cached", async () => {
    h = harness({ ...WIKI, ALLOWED_ROLES: "member" });
    expect((await search("cnc", { realm_access: { roles: ["member"] } })).status).toBe(200);
    expect((await search("cnc")).status).toBe(403);
    expect((await h.call("/api/v1/search/wiki?q=cnc")).status).toBe(401);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("refuses no words, too many, and too many requests", async () => {
    expect((await search("  ")).status).toBe(400);
    expect((await search("x".repeat(201))).status).toBe(400);
    h.limiters.PORTAL_RL_SEARCH.allow = false;
    expect((await search("cnc")).status).toBe(429);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("answers 503 for any failure of the wiki's, and doesn't cache it", async () => {
    for (const fail of [
      async () => new Response("{}", { status: 401 }),
      async () => new Response(null, { status: 302, headers: { Location: "https://elsewhere.example.test/" } }),
      async () => Response.json({ pages: [] }),
      async () => Promise.reject(new TypeError("network")),
    ]) {
      fetchMock.mockImplementationOnce(fail);
      const response = await search("cnc");
      expect(response.status).toBe(503);
      expect(await code(response)).toBe("upstream_unavailable");
    }
    expect((await search("cnc")).status).toBe(200);
  });

  it("without the wiki's settings only this search fails, and the log says why", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    h = harness({ WIKI_URL: "ftp://wiki.example.test", WIKI_SITE_ID: "main" });
    const response = await search("cnc");
    expect(response.status).toBe(503);
    expect(await code(response)).toBe("wiki_not_configured");
    const line = log.mock.calls.map(([text]) => String(text)).find((text) => text.includes("config_error"));
    expect(JSON.parse(line!)).toMatchObject({
      issues: ["WIKI_URL must be an http(s) URL", "WIKI_SITE_ID must be the site's UUID", "WIKI_API_KEY is not set"],
    });
    expect((await h.call("/api/v1/services")).status).toBe(200);
  });
});
