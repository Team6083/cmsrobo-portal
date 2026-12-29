import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { AdminNews, ServicesDocument } from "../src/content-schema";
import { NEWS_CACHED } from "./app";
import {
  adminToken,
  newsEditorToken,
  NEWS_ROLE,
  bearer,
  harness,
  jsonInit,
  resetDatabase,
  silenceLogs,
  token,
  type Harness,
} from "./test/helpers";

const doc: ServicesDocument = {
  categories: [
    { id: "docs", name: { en: "Documents", "zh-TW": "文件" }, visibility: "public" },
    {
      id: "mech",
      name: "Mechanical",
      visibility: "restricted",
      audience: { groups: ["/members/mechanical"] },
    },
  ],
  services: [
    { url: "https://wiki.example.test/", name: "Wiki", icon: "book-open", beta: false, category: "docs", visibility: "public" },
    { url: "https://chat.example.test/", name: "Chat", beta: true, visibility: "signed_in" },
    {
      url: "https://finance.example.test/",
      name: "Finance",
      beta: false,
      category: "docs",
      visibility: "restricted",
      audience: { roles: ["treasurer"] },
    },
    { url: "https://cad.example.test/", name: "CAD", beta: false, category: "mech", visibility: "public" },
  ],
};

let h: Harness;

beforeEach(async () => {
  silenceLogs();
  await resetDatabase();
  h = harness();
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function seedServices(body: ServicesDocument = doc) {
  const response = await h.call(
    "/api/v1/admin/services?icons=lucide",
    jsonInit("PUT", body, { ...bearer(await adminToken()), "If-Match": '"1"' }),
  );
  expect(response.status).toBe(200);
  h.cache.store.clear();
}

async function createNews(body: Record<string, unknown>) {
  const response = await h.call("/api/v1/admin/news", jsonInit("POST", body, bearer(await adminToken())));
  expect(response.status).toBe(201);
  return (await response.json()) as AdminNews;
}

const names = async (response: Response) =>
  ((await response.json()) as { services: { name: unknown }[] }).services.map((service) => service.name);

describe("every response", () => {
  it("carries the version, commit, request id and nosniff, errors too", async () => {
    for (const path of ["/api/v1/services", "/api/v1/nope"]) {
      const response = await h.call(path, { headers: { "X-Request-ID": "req-42" } });
      expect(response.headers.get("X-App-Version")).toBe("1.2.3");
      expect(response.headers.get("X-App-Commit")).toBe("abc1234");
      expect(response.headers.get("X-Request-ID")).toBe("req-42");
      expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    }
  });

  it("makes up a request id when none (or a strange one) comes", async () => {
    const response = await h.call("/api/v1/services", { headers: { "X-Request-ID": "has spaces" } });
    expect(response.headers.get("X-Request-ID")).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("answers unknown paths with a JSON 404 and wrong methods with 405 and Allow", async () => {
    const missing = await h.call("/api/v1/nope");
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: { code: "not_found", message: "No such API" } });

    const wrong = await h.call("/api/v1/services", { method: "DELETE" });
    expect(wrong.status).toBe(405);
    expect(wrong.headers.get("Allow")).toBe("GET, HEAD");
    expect(((await wrong.json()) as { error: { code: string } }).error.code).toBe("method_not_allowed");
  });

  it("answers HEAD like GET, without a body", async () => {
    const response = await h.call("/api/v1/services", { method: "HEAD" });
    expect(response.status).toBe(200);
    expect(await response.text()).toBe("");
  });

  it("answers 500 config_error, and logs every bad key, while settings are missing", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const broken = harness({ ADMIN_ROLES: "", OIDC_ISSUER: undefined, LOG_LEVEL: "loud" });
    const response = await broken.call("/api/v1/services");
    expect(response.status).toBe(500);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("config_error");
    const logged = log.mock.calls.map(([line]) => JSON.parse(String(line)) as { msg: string; issues?: string[] });
    const issues = logged.find((line) => line.msg === "config_error")?.issues ?? [];
    expect(issues).toEqual(
      expect.arrayContaining([
        "OIDC_ISSUER is not set",
        "ADMIN_ROLES is not set",
        "LOG_LEVEL must be one of debug, info, warn, error",
      ]),
    );
  });

  it("writes one access log line per request, without the query string or token", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const harnessWithInfo = harness({ LOG_LEVEL: "info" });
    await harnessWithInfo.call("/api/v1/admin/news/7?secret=1", { headers: bearer(await adminToken()) });
    const lines = log.mock.calls.map(([line]) => String(line));
    const access = lines.map((line) => JSON.parse(line)).find((line) => line.msg === "http_request");
    expect(access).toMatchObject({ method: "GET", route: "/api/v1/admin/news/{id}", status: 404 });
    expect(typeof access.duration_ms).toBe("number");
    expect(typeof access.request_id).toBe("string");
    expect(lines.join("\n")).not.toContain("secret");
    expect(lines.join("\n")).not.toContain("eyJ");
  });
});

describe("service icons", () => {
  const withIcon = (icon: string): ServicesDocument => ({
    categories: [],
    services: [{ url: "https://bot.example.test/", name: "Bot", icon, beta: false, visibility: "public" }],
  });

  it("refuses a name Lucide doesn't have, or that isn't one", async () => {
    for (const [icon, code] of [["no-such-icon", "not_found"], ["../bot", "invalid"]]) {
      const response = await h.call(
        "/api/v1/admin/services?icons=lucide",
        jsonInit("PUT", withIcon(icon), { ...bearer(await adminToken()), "If-Match": '"1"' }),
      );
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({
        error: { details: { fields: expect.arrayContaining([expect.objectContaining({ field: "services[0].icon", code })]) } },
      });
    }
  });

  const shown = async (query: string) => {
    h.cache.store.clear();
    const response = await h.call(`/api/v1/services${query}`);
    return ((await response.json()) as { services: { icon?: string }[] }).services.map((service) => service.icon);
  };

  it("leaves out a stored name Lucide has dropped, so the page shows its default", async () => {
    await seedServices(withIcon("bot"));
    expect(await shown("?icons=lucide")).toEqual(["bot"]);
    await env.DB.prepare("UPDATE services SET lucide_icon = 'dropped-icon'").run();
    expect(await shown("?icons=lucide")).toEqual([undefined]);
  });

  it("reads a row written before lucide_icon", async () => {
    await seedServices(withIcon("bot"));
    await env.DB.prepare("UPDATE services SET lucide_icon = NULL, icon = 'chart'").run();
    expect(await shown("?icons=lucide")).toEqual(["chart-line"]);
  });

  it("refuses a save from a page that doesn't say its icons are Lucide's, even at the current version", async () => {
    await seedServices(withIcon("book-open"));
    const response = await h.call(
      "/api/v1/admin/services",
      jsonInit("PUT", withIcon("book"), { ...bearer(await adminToken()), "If-Match": '"2"' }),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: { code: "reload_required" } });
    expect(await shown("?icons=lucide")).toEqual(["book-open"]);
  });

  it("gives an older page, and an older Worker, only the names they know", async () => {
    await seedServices(withIcon("book-open"));
    expect(await shown("")).toEqual(["book"]);
    expect(await env.DB.prepare("SELECT icon FROM services").first("icon")).toBe("book");
    await env.DB.prepare("UPDATE services_version SET version = 1").run();
    await seedServices(withIcon("bot"));
    expect(await shown("")).toEqual([undefined]);
    expect(await env.DB.prepare("SELECT icon FROM services").first("icon")).toBeNull();
  });
});

describe("GET /api/v1/services", () => {
  beforeEach(() => seedServices());

  it("shows visitors the public services, in categories that still have one", async () => {
    const response = await h.call("/api/v1/services?icons=lucide");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=3600, stale-while-revalidate=86400");
    expect(response.headers.get("Vary")).toBe("Authorization");
    expect(await response.json()).toEqual({
      categories: [{ id: "docs", name: { en: "Documents", "zh-TW": "文件" } }],
      services: [{ url: "https://wiki.example.test/", name: "Wiki", icon: "book-open", beta: false, category: "docs" }],
    });
  });

  it("never says who may see an item", async () => {
    const body = JSON.stringify(await (await h.call("/api/v1/services", { headers: bearer(await adminToken()) })).json());
    expect(body).not.toContain("visibility");
    expect(body).not.toContain("audience");
  });

  it("adds what a signed-in member may see, cached privately", async () => {
    const response = await h.call("/api/v1/services", { headers: bearer(await token()) });
    expect(response.headers.get("Cache-Control")).toBe("private, max-age=300");
    expect(await names(response)).toEqual(["Wiki", "Chat"]);
  });

  it("shows restricted items to a role or a group the audience names, including subgroups", async () => {
    const treasurer = await token({ realm_access: { roles: ["treasurer"] } });
    expect(await names(await h.call("/api/v1/services", { headers: bearer(treasurer) }))).toEqual([
      "Wiki",
      "Chat",
      "Finance",
    ]);
    const mechanic = await token({ groups: ["/members/mechanical/drivetrain"] });
    const response = await h.call("/api/v1/services", { headers: bearer(mechanic) });
    const body = (await response.json()) as { categories: { id: string }[]; services: { name: unknown }[] };
    expect(body.services.map((service) => service.name)).toEqual(["Wiki", "Chat", "CAD"]);
    expect(body.categories.map((category) => category.id)).toEqual(["docs", "mech"]);
  });

  it("doesn't take a group's prefix for the group", async () => {
    const other = await token({ groups: ["/members/mechanical-design"] });
    expect(await names(await h.call("/api/v1/services", { headers: bearer(other) }))).toEqual(["Wiki", "Chat"]);
  });

  it("hides a service when its category is hidden, even if the service is public", async () => {
    const names_ = await names(await h.call("/api/v1/services", { headers: bearer(await token()) }));
    expect(names_).not.toContain("CAD");
  });

  it("shows admins everything", async () => {
    expect(await names(await h.call("/api/v1/services", { headers: bearer(await adminToken()) }))).toEqual([
      "Wiki",
      "Chat",
      "Finance",
      "CAD",
    ]);
  });

  it("keeps signed_in items from members who don't pass ALLOWED_ROLES", async () => {
    const strict = harness({ ALLOWED_ROLES: "member" });
    expect(await names(await strict.call("/api/v1/services", { headers: bearer(await token()) }))).toEqual(["Wiki"]);
    const member = await token({ realm_access: { roles: ["member"] } });
    expect(await names(await strict.call("/api/v1/services", { headers: bearer(member) }))).toEqual(["Wiki", "Chat"]);
  });

  it("keeps restricted items from members who don't pass ALLOWED_ROLES, even in the audience", async () => {
    const strict = harness({ ALLOWED_ROLES: "member" });
    const outsider = await token({ realm_access: { roles: ["treasurer"] } });
    expect(await names(await strict.call("/api/v1/services", { headers: bearer(outsider) }))).toEqual(["Wiki"]);
    const treasurer = await token({ realm_access: { roles: ["treasurer", "member"] } });
    expect(await names(await strict.call("/api/v1/services", { headers: bearer(treasurer) }))).toEqual([
      "Wiki",
      "Chat",
      "Finance",
    ]);
  });

  it("reads D1 once per cache period", async () => {
    await h.call("/api/v1/services");
    await env.DB.prepare("UPDATE services SET name = '\"Changed\"'").run();
    expect(await names(await h.call("/api/v1/services"))).toEqual(["Wiki"]);
    h.cache.store.clear();
    expect(await names(await h.call("/api/v1/services"))).toEqual(["Changed"]);
  });

  it("counts Taiwan and elsewhere against different limits, by IP", async () => {
    await h.call("/api/v1/services", { cf: { country: "TW" }, headers: { "CF-Connecting-IP": "203.0.113.5" } });
    await h.call("/api/v1/services", { cf: { country: "US" }, headers: { "CF-Connecting-IP": "198.51.100.7" } });
    await h.call("/api/v1/services");
    expect(h.limiters.PORTAL_RL_SERVICES_TW.calls).toEqual([{ key: "203.0.113.5" }]);
    expect(h.limiters.PORTAL_RL_SERVICES_OTHER.calls).toEqual([{ key: "198.51.100.7" }, { key: "unknown" }]);
  });

  it("answers 429 rate_limited with Retry-After once over the limit", async () => {
    h.limiters.PORTAL_RL_SERVICES_OTHER.allow = false;
    const response = await h.call("/api/v1/services");
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("60");
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("rate_limited");
  });
});

describe("tokens", () => {
  const status = async (value: string) =>
    (await h.call("/api/v1/services", { headers: bearer(value) })).status;

  it("refuses tokens that aren't Bearer access tokens for this API", async () => {
    expect(await status(await token({ typ: "ID" }))).toBe(401);
    expect(await status(await token({ typ: "Refresh" }))).toBe(401);
    expect(await status(await token({ aud: "someone-else" }))).toBe(401);
    expect(await status(await token({ iss: "https://evil.example.test/realms/team" }))).toBe(401);
    const past = Math.floor(Date.now() / 1000) - 3600;
    expect(await status(await token({ exp: past, iat: past - 300 }))).toBe(401);
    expect(await status(await token({}, { kid: "unknown" }))).toBe(401);
    expect(await status("not-a-jwt")).toBe(401);
  });

  it("accepts a token within the clock skew", async () => {
    const justExpired = Math.floor(Date.now() / 1000) - 30;
    expect(await status(await token({ exp: justExpired }))).toBe(200);
  });

  it("refuses an Authorization header that isn't Bearer", async () => {
    const response = await h.call("/api/v1/services", { headers: { Authorization: "Basic dXNlcjpwYXNz" } });
    expect(response.status).toBe(401);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("unauthenticated");
  });

  it("counts bad tokens by IP, and turns them away with 429 once over the limit", async () => {
    const bad = await token({ typ: "ID" });
    await h.call("/api/v1/services", { headers: { ...bearer(bad), "CF-Connecting-IP": "192.0.2.9" } });
    expect(h.limiters.PORTAL_RL_BAD_TOKEN.calls).toEqual([{ key: "192.0.2.9" }]);
    h.limiters.PORTAL_RL_BAD_TOKEN.allow = false;
    expect(await status(bad)).toBe(429);
  });

  it("doesn't count an expired token, so a crowd behind one IP still gets 401 and renews", async () => {
    const past = Math.floor(Date.now() / 1000) - 3600;
    const expired = await token({ exp: past, iat: past - 300 });
    h.limiters.PORTAL_RL_BAD_TOKEN.allow = false;
    expect(await status(expired)).toBe(401);
    expect(h.limiters.PORTAL_RL_BAD_TOKEN.calls).toEqual([]);
  });

  it("answers 503 upstream_unavailable when there is no key to check with", async () => {
    const { UpstreamUnavailable } = await import("./auth");
    h.deps.keysFor = () => async () => {
      throw new UpstreamUnavailable("down");
    };
    const response = await h.call("/api/v1/services", { headers: bearer(await token()) });
    expect(response.status).toBe(503);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("upstream_unavailable");
  });
});

describe("GET /api/v1/news", () => {
  it("gives the newest five the caller may see, newest first", async () => {
    for (let day = 1; day <= 6; day++) {
      await createNews({ text: `Public ${day}`, date: `2026-12-0${day}` });
    }
    await createNews({ text: "Members only", date: "2026-12-10", visibility: "signed_in" });
    h.cache.store.clear();

    const anonymous = (await (await h.call("/api/v1/news")).json()) as { items: { text: string }[] };
    expect(anonymous.items.map((item) => item.text)).toEqual(["Public 6", "Public 5", "Public 4", "Public 3", "Public 2"]);

    const member = await h.call("/api/v1/news", { headers: bearer(await token()) });
    expect(member.headers.get("Cache-Control")).toBe("private, max-age=60");
    const body = (await member.json()) as { items: Record<string, unknown>[] };
    expect(body.items[0]).toEqual({ id: expect.any(Number), text: "Members only", date: "2026-12-10" });
  });

  it("finds visible news beyond the cached page, including role and subgroup matches", async () => {
    const date = "2026-12-01";
    for (let i = 1; i <= 5; i++) await createNews({ text: `Public ${i}`, date });
    await createNews({ text: "Member", date, visibility: "signed_in" });
    await createNews({ text: "Role", date, visibility: "restricted", audience: { roles: ["mentor"] } });
    await createNews({ text: "Group", date, visibility: "restricted", audience: { groups: ["/team"] } });
    await env.DB.prepare(
      `INSERT INTO news (text, date, visibility, audience, created_at, updated_at)
       SELECT '"Hidden"', ?1, 'restricted', '{"groups":["/tea"]}', ?1, ?1 FROM json_each(?2)`,
    )
      .bind(date, JSON.stringify(Array(NEWS_CACHED).fill(0)))
      .run();
    await createNews({ text: "Newest", date });

    const titles = async (caller: Harness, headers: Record<string, string> = {}) => {
      const response = await caller.call("/api/v1/news", { headers });
      const body = (await response.json()) as { items: { text: string }[] };
      return body.items.map((item) => item.text);
    };
    const publicTitles = ["Newest", "Public 5", "Public 4", "Public 3", "Public 2"];
    expect(await titles(h)).toEqual(publicTitles);
    const headers = bearer(await token({ realm_access: { roles: ["mentor"] }, groups: ["/team/design"] }));
    expect(await titles(h, headers)).toEqual(["Newest", "Group", "Role", "Member", "Public 5"]);
    expect(await titles(harness({ ALLOWED_ROLES: "staff" }), headers)).toEqual(publicTitles);
  });

  it("is cached for a minute in public", async () => {
    const response = await h.call("/api/v1/news");
    expect(response.headers.get("Cache-Control")).toBe("public, max-age=60");
  });

  it("drops the cached copy when news changes", async () => {
    expect((await (await h.call("/api/v1/news")).json()) as unknown).toEqual({ items: [] });
    await createNews({ text: "Hello", date: "2026-12-21" });
    const body = (await (await h.call("/api/v1/news")).json()) as { items: { text: string }[] };
    expect(body.items.map((item) => item.text)).toEqual(["Hello"]);
  });
});

describe("GET /api/v1/me", () => {
  it("needs a token", async () => {
    expect((await h.call("/api/v1/me")).status).toBe(401);
  });

  it("says who the caller is and what this API makes of their roles", async () => {
    const response = await h.call("/api/v1/me", {
      headers: bearer(await adminToken({ realm_access: { roles: ["offline_access"] } })),
    });
    expect(await response.json()).toEqual({
      sub: "user-1",
      name: "Ada Lovelace",
      email: "ada@example.test",
      roles: ["cmsrobo-portal-api:admin"],
      isAdmin: true,
      canEditNews: true,
      allowed: true,
    });
  });

  it("says a news editor may manage the news, not the services", async () => {
    const response = await h.call("/api/v1/me", { headers: bearer(await newsEditorToken()) });
    expect(await response.json()).toMatchObject({ roles: [NEWS_ROLE], isAdmin: false, canEditNews: true });
  });
});

describe("managing services", () => {
  const put = async (body: unknown, ifMatch?: string, auth?: string) =>
    h.call(
      "/api/v1/admin/services?icons=lucide",
      jsonInit("PUT", body, {
        ...bearer(auth ?? (await adminToken())),
        ...(ifMatch !== undefined && { "If-Match": ifMatch }),
      }),
    );

  it("is for admins only", async () => {
    expect((await h.call("/api/v1/admin/services")).status).toBe(401);
    const response = await h.call("/api/v1/admin/services", { headers: bearer(await token()) });
    expect(response.status).toBe(403);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe("forbidden");
  });

  it("gives everything with who may see it, and the version as a strong ETag and in the body", async () => {
    await seedServices();
    const response = await h.call("/api/v1/admin/services", { headers: bearer(await adminToken()) });
    expect(response.headers.get("ETag")).toBe('"2"');
    // no-transform keeps Cloudflare from compressing it, which weakens the ETag.
    expect(response.headers.get("Cache-Control")).toBe("no-store, no-transform");
    expect(await response.json()).toEqual({ version: 2, ...doc });
  });

  it("replaces the whole list, records who changed what, and drops the cached copy", async () => {
    await h.call("/api/v1/services");
    expect(h.cache.store.has("services-lucide")).toBe(true);

    const response = await put(doc, '"1"');
    expect(response.status).toBe(200);
    expect(response.headers.get("ETag")).toBe('"2"');
    expect(h.cache.store.has("services-lucide")).toBe(false);

    const audit = await env.DB.prepare("SELECT * FROM audit_log").all<Record<string, string>>();
    expect(audit.results).toHaveLength(1);
    expect(audit.results[0]).toMatchObject({ actor: "user-1", action: "replace", objectType: "services" });
    const changes = JSON.parse(audit.results[0].changes) as { field: string; from: unknown; to: unknown }[];
    expect(changes).toContainEqual({ field: "services[0]", from: null, to: doc.services[0] });
  });

  it("needs If-Match: 428 without it or with *, 412 for a weak or stale tag, 400 when malformed", async () => {
    const code = async (response: Response) => [
      response.status,
      ((await response.json()) as { error: { code: string } }).error.code,
    ];
    expect(await code(await put(doc))).toEqual([428, "if_match_required"]);
    expect(await code(await put(doc, "*"))).toEqual([428, "if_match_required"]);
    expect(await code(await put(doc, 'W/"1"'))).toEqual([412, "version_conflict"]);
    expect(await code(await put(doc, '"7"'))).toEqual([412, "version_conflict"]);
    const malformed = await put(doc, "1");
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toMatchObject({
      error: { code: "invalid_request", details: { fields: [{ field: "If-Match", code: "invalid" }] } },
    });
    expect((await put(doc, '"1", "2"')).status).toBe(400);
  });

  it("tells the second of two admins working from the same version that it changed", async () => {
    expect((await put(doc, '"1"')).status).toBe(200);
    const late = await put({ categories: [], services: [] }, '"1"');
    expect(late.status).toBe(412);
    expect(late.headers.get("ETag")).toBe('"2"');
  });

  it("writes nothing for a change that changes nothing", async () => {
    await seedServices();
    const response = await put(doc, '"2"');
    expect(response.status).toBe(200);
    expect(response.headers.get("ETag")).toBe('"2"');
    const audit = await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log").first<{ n: number }>();
    expect(audit?.n).toBe(1);
  });

  it("lists every problem in details.fields", async () => {
    const response = await put(
      {
        categories: [{ id: "docs", name: " Docs" }],
        services: [{ url: "javascript:alert(1)", name: "X", category: "nope", colour: "red" }],
      },
      '"1"',
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { code: string; details: { fields: unknown[] } } };
    expect(body.error.code).toBe("invalid_request");
    expect(body.error.details.fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: "categories[0].name", code: "surrounding_whitespace" }),
        expect.objectContaining({ field: "services[0].url", code: "invalid" }),
        expect.objectContaining({ field: "services[0].colour", code: "unknown_field" }),
      ]),
    );
  });

  it("takes {username} in a service's address only in the query string", async () => {
    const service = (url: string) => ({ categories: [], services: [{ url, name: "AI" }] });
    const refused = await put(service("https://ai.example.test/{username}"), '"1"');
    expect(refused.status).toBe(400);
    const body = (await refused.json()) as { error: { details: { fields: unknown[] } } };
    expect(body.error.details.fields).toEqual([
      expect.objectContaining({ field: "services[0].url", code: "username_outside_query" }),
    ]);

    const url = "https://ai.example.test/login?email={username}@example.test";
    const saved = await put(service(url), '"1"');
    expect(saved.status).toBe(200);
    expect(((await saved.json()) as { services: { url: string }[] }).services[0].url).toBe(url);
  });

  it("refuses bodies over 1 MiB with 413", async () => {
    const response = await put({ categories: [], services: [], padding: "x".repeat(1024 * 1024) }, '"1"');
    expect(response.status).toBe(413);
  });

  it("counts writes per admin", async () => {
    await put(doc, '"1"');
    expect(h.limiters.PORTAL_RL_WRITE.calls).toEqual([{ key: "user-1" }]);
    h.limiters.PORTAL_RL_WRITE.allow = false;
    expect((await put(doc, '"2"')).status).toBe(429);
  });

  it("stores a few hundred services in one write", async () => {
    const many: ServicesDocument = {
      categories: [],
      services: Array.from({ length: 300 }, (_, i) => ({
        url: `https://s${i}.example.test/`,
        name: `Service ${i}`,
        beta: false,
        visibility: "public" as const,
      })),
    };
    expect((await put(many, '"1"')).status).toBe(200);
    expect((await names(await h.call("/api/v1/services"))).length).toBe(300);
  });
});

describe("managing news", () => {
  const admin = async (extra: Record<string, string> = {}) => ({ ...bearer(await adminToken()), ...extra });

  it("lets a news editor (NEWS_ROLES) manage the news, but not the services", async () => {
    const editor = bearer(await newsEditorToken());
    const created = await h.call("/api/v1/admin/news", jsonInit("POST", { text: "Hi", date: "2026-12-21" }, editor));
    expect(created.status).toBe(201);
    const item = (await created.json()) as AdminNews;
    expect((await h.call("/api/v1/admin/news", { headers: editor })).status).toBe(200);
    const patched = await h.call(
      `/api/v1/admin/news/${item.id}`,
      jsonInit("PATCH", { text: "Hello" }, { ...editor, "If-Match": '"1"' }),
    );
    expect(patched.status).toBe(200);
    expect((await h.call("/api/v1/admin/services", { headers: editor })).status).toBe(403);
  });

  it("refuses someone with neither role, and a news role when NEWS_ROLES isn't set", async () => {
    const member = bearer(await token());
    expect((await h.call("/api/v1/admin/news", { headers: member })).status).toBe(403);
    const adminsOnly = harness({ NEWS_ROLES: undefined });
    expect((await adminsOnly.call("/api/v1/admin/news", { headers: bearer(await newsEditorToken()) })).status).toBe(403);
  });

  it("creates an item: 201 with Location and ETag", async () => {
    const response = await h.call(
      "/api/v1/admin/news",
      jsonInit("POST", { text: { en: "Hi", "zh-TW": "嗨" }, date: "2026-12-21" }, await admin()),
    );
    expect(response.status).toBe(201);
    const item = (await response.json()) as AdminNews;
    expect(response.headers.get("Location")).toBe(`/api/v1/admin/news/${item.id}`);
    expect(response.headers.get("ETag")).toBe('"1"');
    expect(item).toMatchObject({ text: { en: "Hi", "zh-TW": "嗨" }, date: "2026-12-21", visibility: "public", version: 1 });
  });

  it("updates with If-Match, removes a field with null and bumps the version", async () => {
    const item = await createNews({ text: "Hi", date: "2026-12-21", url: "https://example.test/" });
    const response = await h.call(
      `/api/v1/admin/news/${item.id}`,
      jsonInit("PATCH", { text: "Hello", url: null }, await admin({ "If-Match": '"1"' })),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("ETag")).toBe('"2"');
    const updated = (await response.json()) as AdminNews;
    expect(updated.text).toBe("Hello");
    expect(updated.url).toBeUndefined();

    const audit = await env.DB.prepare("SELECT changes FROM audit_log WHERE action = 'update'").first<{ changes: string }>();
    expect(JSON.parse(audit!.changes)).toEqual([
      { field: "text", from: "Hi", to: "Hello" },
      { field: "url", from: "https://example.test/", to: null },
    ]);
  });

  it("checks the item as a whole after a patch", async () => {
    const item = await createNews({ text: "Hi", date: "2026-12-21" });
    const response = await h.call(
      `/api/v1/admin/news/${item.id}`,
      jsonInit("PATCH", { visibility: "restricted" }, await admin({ "If-Match": '"1"' })),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({
      error: { details: { fields: [{ field: "audience", code: "required" }] } },
    });
  });

  it("leaves the version alone for a patch that changes nothing", async () => {
    const item = await createNews({ text: "Hi", date: "2026-12-21" });
    const response = await h.call(
      `/api/v1/admin/news/${item.id}`,
      jsonInit("PATCH", { text: "Hi" }, await admin({ "If-Match": '"1"' })),
    );
    expect(response.headers.get("ETag")).toBe('"1"');
    const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'update'").first<{ n: number }>();
    expect(count?.n).toBe(0);
  });

  it("deletes with If-Match: 204, then 404", async () => {
    const item = await createNews({ text: "Bye", date: "2026-12-21" });
    const path = `/api/v1/admin/news/${item.id}`;
    expect((await h.call(path, { method: "DELETE", headers: await admin() })).status).toBe(428);
    expect((await h.call(path, { method: "DELETE", headers: await admin({ "If-Match": '"9"' }) })).status).toBe(412);
    expect((await h.call(path, { method: "DELETE", headers: await admin({ "If-Match": '"1"' }) })).status).toBe(204);
    expect((await h.call(path, { headers: await admin() })).status).toBe(404);
    const audit = await env.DB.prepare("SELECT action FROM audit_log ORDER BY id").all<{ action: string }>();
    expect(audit.results.map((row) => row.action)).toEqual(["create", "delete"]);
  });

  it("gives one item with its ETag", async () => {
    const item = await createNews({ text: "Hi", date: "2026-12-21" });
    const response = await h.call(`/api/v1/admin/news/${item.id}`, { headers: await admin() });
    expect(response.headers.get("ETag")).toBe('"1"');
  });

  it("pages through everything, newest first", async () => {
    for (let day = 1; day <= 5; day++) await createNews({ text: `N${day}`, date: `2026-12-0${day}` });
    const first = (await (await h.call("/api/v1/admin/news?limit=2", { headers: await admin() })).json()) as {
      items: AdminNews[];
      nextCursor: string | null;
    };
    expect(first.items.map((item) => item.text)).toEqual(["N5", "N4"]);
    const second = (await (
      await h.call(`/api/v1/admin/news?limit=2&cursor=${first.nextCursor}`, { headers: await admin() })
    ).json()) as { items: AdminNews[]; nextCursor: string | null };
    expect(second.items.map((item) => item.text)).toEqual(["N3", "N2"]);
    const third = (await (
      await h.call(`/api/v1/admin/news?limit=2&cursor=${second.nextCursor}`, { headers: await admin() })
    ).json()) as { items: AdminNews[]; nextCursor: string | null };
    expect(third.items.map((item) => item.text)).toEqual(["N1"]);
    expect(third.nextCursor).toBeNull();
  });

  it("refuses a limit below 1 or a cursor it didn't give, and caps a large limit", async () => {
    expect((await h.call("/api/v1/admin/news?limit=0", { headers: await admin() })).status).toBe(400);
    expect((await h.call("/api/v1/admin/news?limit=abc", { headers: await admin() })).status).toBe(400);
    expect((await h.call("/api/v1/admin/news?cursor=zzz", { headers: await admin() })).status).toBe(400);
    expect((await h.call("/api/v1/admin/news?limit=100000", { headers: await admin() })).status).toBe(200);
  });
});
