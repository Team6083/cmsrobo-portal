// @vitest-environment node
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const SCRIPT = resolve(__dirname, "write-config.mjs");
const INLINE = "window.answer = 42;";

const config = {
  apis: {
    orders: { baseUrl: "https://orders.example.org/api/v1" },
    parts: { baseUrl: "https://parts.example.org" },
  },
  oidc: { authority: "https://auth.example.org/realms/x", clientId: "app-web", scope: "openid" },
};

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "write-config-"));
  mkdirSync(join(dir, "build/client"), { recursive: true });
  writeFileSync(
    join(dir, "build/client/index.html"),
    `<html><head><script>${INLINE}</script><script type="module" src="/assets/a.js"></script></head></html>`,
  );
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "example-app" }));
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

function run(env: Record<string, string>) {
  return spawnSync(process.execPath, [SCRIPT], {
    cwd: dir,
    env: {
      ...process.env,
      APP_CONFIG: "",
      VITE_BASE_PATH: "",
      WORKER_NAME: "",
      WORKERS_CI: "",
      WORKERS_DEV: "",
      D1_DATABASE_ID: "",
      D1_DATABASE_NAME: "",
      OIDC_AUDIENCE: "",
      ADMIN_ROLES: "",
      ALLOWED_ROLES: "",
      NEWS_ROLES: "",
      OIDC_CLOCK_SKEW: "",
      OIDC_GROUPS_CLAIM: "",
      LOG_LEVEL: "",
      WIKI_URL: "",
      WIKI_SITE_ID: "",
      WIKI_API_KEY: "",
      ...env,
    },
    encoding: "utf8",
  });
}

const read = (path: string) => readFileSync(join(dir, path), "utf8");
const readJsonc = (path: string) => JSON.parse(read(path).replace(/^\/\/.*\n/gm, ""));

const WORKERS_BUILD = {
  WORKERS_CI: "1",
  D1_DATABASE_ID: "11111111-1111-1111-1111-111111111111",
  OIDC_AUDIENCE: "team-portal-api",
  ADMIN_ROLES: "team-portal-api:admin",
};

describe("write-config", () => {
  it("writes config.json, headers and the wrangler config", () => {
    const result = run({ APP_CONFIG: JSON.stringify(config) });
    expect(result.status).toBe(0);

    expect(JSON.parse(read("build/client/config.json"))).toEqual(config);

    const headers = read("build/client/_headers");
    const csp = headers.match(/Content-Security-Policy: (.*)/)?.[1] ?? "";
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain(
      "connect-src 'self' https://orders.example.org https://parts.example.org https://auth.example.org https://cloudflareinsights.com",
    );
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).toContain("img-src 'self' data: https:");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(headers).toContain("X-Content-Type-Options: nosniff");
    expect(headers).toContain("Permissions-Policy:");
    expect(headers).toMatch(/\/assets\/\*\n {2}Cache-Control: public, max-age=31536000, immutable/);

    const wrangler = readJsonc("wrangler.jsonc");
    expect(wrangler.name).toBe("example-app");
    expect(wrangler.main).toBe("worker/index.ts");
    expect(wrangler.assets.not_found_handling).toBe("single-page-application");
    expect(wrangler.assets.run_worker_first).toEqual(["/api/*"]);
    expect(wrangler.workers_dev).toBe(true);
    expect(wrangler.preview_urls).toBe(true);
    expect(wrangler.vars.OIDC_ISSUER).toBe("https://auth.example.org/realms/x");
    expect(wrangler.vars.OIDC_AUDIENCE).toBe("portal-api");
  });

  it("gives Previews this build's database and settings, with rate limit counters of their own", () => {
    const result = run({ ...WORKERS_BUILD, APP_CONFIG: JSON.stringify(config), ALLOWED_ROLES: "member", NEWS_ROLES: "team-portal-api:news", WIKI_URL: "https://wiki.example.org", WIKI_API_KEY: "hush" });
    expect(result.status).toBe(0);
    const wrangler = readJsonc("wrangler.jsonc");
    expect(wrangler.vars.WIKI_URL).toBe("https://wiki.example.org");
    // A secret: set on the Worker, never written to a file.
    expect(JSON.stringify(wrangler)).not.toContain("hush");
    expect(wrangler.d1_databases).toEqual([
      expect.objectContaining({ binding: "DB", database_id: WORKERS_BUILD.D1_DATABASE_ID }),
    ]);
    // A Preview build's own build variables name the Previews' D1.
    expect(wrangler.previews.d1_databases).toEqual(wrangler.d1_databases);
    expect(wrangler.vars.OIDC_AUDIENCE).toBe("team-portal-api");
    expect(wrangler.vars.ADMIN_ROLES).toBe("team-portal-api:admin");
    expect(wrangler.vars.ALLOWED_ROLES).toBe("member");
    expect(wrangler.vars.NEWS_ROLES).toBe("team-portal-api:news");
    // Previews take no settings from production: they need their own copy.
    expect(wrangler.previews.vars).toEqual(wrangler.vars);

    const ids = (list: { namespace_id: string }[]) => list.map((limit) => limit.namespace_id);
    const production = ids(wrangler.ratelimits);
    const previews = ids(wrangler.previews.ratelimits);
    expect(new Set([...production, ...previews]).size).toBe(production.length + previews.length);
  });

  it("fails a Workers Builds build without the Worker's variables", () => {
    const result = run({ WORKERS_CI: "1", APP_CONFIG: JSON.stringify(config) });
    expect(result.status).toBe(1);
    for (const name of ["D1_DATABASE_ID", "OIDC_AUDIENCE", "ADMIN_ROLES"]) {
      expect(result.stderr).toContain(`${name} is not set`);
    }
    expect(existsSync(join(dir, "build/client/config.json"))).toBe(false);
  });

  it("refuses roles that aren't <role> or <client-id>:<role>", () => {
    const result = run({ ...WORKERS_BUILD, APP_CONFIG: JSON.stringify(config), ADMIN_ROLES: "admin, a:b:c" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("ADMIN_ROLES has entries that are neither <role> nor <client-id>:<role>: a:b:c");
  });

  it("writes the web app manifest, named after the organization", () => {
    const result = run({ APP_CONFIG: JSON.stringify({ ...config, orgName: "Example Robotics" }) });
    expect(result.status).toBe(0);
    const manifest = JSON.parse(read("build/client/manifest.webmanifest"));
    expect(manifest.name).toBe("Portal · Example Robotics");
    expect(manifest.start_url).toBe("/");
  });

  it("puts the manifest under VITE_BASE_PATH", () => {
    run({ APP_CONFIG: JSON.stringify(config), VITE_BASE_PATH: "/portal" });
    const manifest = JSON.parse(read("build/client/manifest.webmanifest"));
    expect(manifest.name).toBe("Portal");
    expect(manifest.scope).toBe("/portal/");
  });

  it("writes the manifest without APP_CONFIG too", () => {
    expect(run({}).status).toBe(0);
    expect(JSON.parse(read("build/client/manifest.webmanifest")).name).toBe("Portal");
  });

  it("keeps preview URLs on when the workers.dev URL is off, unless PREVIEW_URLS turns them off", () => {
    run({ APP_CONFIG: JSON.stringify(config), WORKERS_DEV: "false" });
    expect(read("wrangler.jsonc")).toContain('"preview_urls": true');
    run({ APP_CONFIG: JSON.stringify(config), PREVIEW_URLS: "off" });
    expect(read("wrangler.jsonc")).toContain('"preview_urls": false');
  });

  it("turns the workers.dev URL off with WORKERS_DEV", () => {
    for (const value of ["false", "0", "OFF"]) {
      run({ APP_CONFIG: JSON.stringify(config), WORKERS_DEV: value });
      expect(read("wrangler.jsonc")).toContain('"workers_dev": false');
    }
    run({ APP_CONFIG: JSON.stringify(config), WORKERS_DEV: "true" });
    expect(read("wrangler.jsonc")).toContain('"workers_dev": true');
  });

  it("allows index.html's inline scripts by hash", async () => {
    run({ APP_CONFIG: JSON.stringify(config) });
    const { createHash } = await import("node:crypto");
    const hash = createHash("sha256").update(INLINE).digest("base64");
    expect(read("build/client/_headers")).toContain(`'sha256-${hash}'`);
  });

  it("names the Worker from WORKER_NAME", () => {
    run({ APP_CONFIG: JSON.stringify(config), WORKER_NAME: "portal-staging" });
    expect(read("wrangler.jsonc")).toContain('"name": "portal-staging"');
  });

  it("writes no config.json without APP_CONFIG", () => {
    const result = run({});
    expect(result.status).toBe(0);
    expect(existsSync(join(dir, "build/client/config.json"))).toBe(false);
    expect(existsSync(join(dir, "build/client/_headers"))).toBe(true);
  });

  it("fails a Workers Builds build without APP_CONFIG", () => {
    const result = run({ WORKERS_CI: "1" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("APP_CONFIG is not set");
    expect(existsSync(join(dir, "wrangler.jsonc"))).toBe(false);
  });

  it("strips legacy content from APP_CONFIG before writing config.json", () => {
    const result = run({
      APP_CONFIG: JSON.stringify({ ...config, services: [], categories: null, news: "old" }),
    });
    expect(result.status).toBe(0);
    expect(JSON.parse(readFileSync(join(dir, "build/client/config.json"), "utf8"))).toEqual(config);
  });

  it("still rejects insecure origins alongside legacy content", () => {
    const result = run({
      APP_CONFIG: JSON.stringify({
        ...config,
        apis: { orders: { baseUrl: "http://orders.example.org" } },
        services: [{ url: "https://wiki.example.org", name: "x" }],
      }),
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("ignoring APP_CONFIG.services");
    expect(result.stderr).toContain("apis.orders.baseUrl must use https");
    expect(existsSync(join(dir, "build/client/config.json"))).toBe(false);
  });

  it("fails on JSON that doesn't parse", () => {
    const result = run({ APP_CONFIG: "{" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("APP_CONFIG is not valid JSON");
  });
});
