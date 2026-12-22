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
      PREVIEW_D1_DATABASE_ID: "",
      PREVIEW_D1_DATABASE_NAME: "",
      ADMIN_ROLES: "",
      ALLOWED_ROLES: "",
      OIDC_CLOCK_SKEW: "",
      OIDC_GROUPS_CLAIM: "",
      LOG_LEVEL: "",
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
  PREVIEW_D1_DATABASE_ID: "22222222-2222-2222-2222-222222222222",
  ADMIN_ROLES: "cmsrobo-portal-api:admin",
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
    expect(wrangler.vars.OIDC_AUDIENCE).toBe("cmsrobo-portal-api");
  });

  it("gives Previews their own database, settings and rate limit counters", () => {
    const result = run({ ...WORKERS_BUILD, APP_CONFIG: JSON.stringify(config), ALLOWED_ROLES: "member" });
    expect(result.status).toBe(0);
    const wrangler = readJsonc("wrangler.jsonc");
    expect(wrangler.d1_databases).toEqual([
      expect.objectContaining({ binding: "DB", database_id: WORKERS_BUILD.D1_DATABASE_ID }),
    ]);
    expect(wrangler.previews.d1_databases).toEqual([
      expect.objectContaining({ binding: "DB", database_id: WORKERS_BUILD.PREVIEW_D1_DATABASE_ID }),
    ]);
    expect(wrangler.vars.ADMIN_ROLES).toBe("cmsrobo-portal-api:admin");
    expect(wrangler.vars.ALLOWED_ROLES).toBe("member");
    // Previews take no settings from production: they need their own copy.
    expect(wrangler.previews.vars).toEqual(wrangler.vars);

    const ids = (list: { namespace_id: string }[]) => list.map((limit) => limit.namespace_id);
    const production = ids(wrangler.ratelimits);
    const previews = ids(wrangler.previews.ratelimits);
    expect(new Set([...production, ...previews]).size).toBe(production.length + previews.length);

    const migrations = readJsonc("wrangler.preview-migrations.jsonc");
    expect(migrations.d1_databases[0].database_id).toBe(WORKERS_BUILD.PREVIEW_D1_DATABASE_ID);
  });

  it("fails a Workers Builds build without the Worker's variables", () => {
    const result = run({ WORKERS_CI: "1", APP_CONFIG: JSON.stringify(config) });
    expect(result.status).toBe(1);
    for (const name of ["D1_DATABASE_ID", "PREVIEW_D1_DATABASE_ID", "ADMIN_ROLES"]) {
      expect(result.stderr).toContain(`${name} is not set`);
    }
    expect(existsSync(join(dir, "build/client/config.json"))).toBe(false);
  });

  it("refuses to let Previews write to the production database", () => {
    const result = run({
      ...WORKERS_BUILD,
      APP_CONFIG: JSON.stringify(config),
      PREVIEW_D1_DATABASE_ID: WORKERS_BUILD.D1_DATABASE_ID,
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("PREVIEW_D1_DATABASE_ID must name another D1");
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

  it("fails the build, listing every problem, when APP_CONFIG is invalid", () => {
    const result = run({
      APP_CONFIG: JSON.stringify({
        ...config,
        apis: { orders: { baseUrl: "http://orders.example.org" } },
        services: [{ url: "https://wiki.example.org", name: "x" }],
      }),
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("services is no longer read from config.json");
    expect(result.stderr).toContain("apis.orders.baseUrl must use https");
    expect(existsSync(join(dir, "build/client/config.json"))).toBe(false);
  });

  it("fails on JSON that doesn't parse", () => {
    const result = run({ APP_CONFIG: "{" });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("APP_CONFIG is not valid JSON");
  });
});
