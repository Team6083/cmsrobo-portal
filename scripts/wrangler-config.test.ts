// @vitest-environment node
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { COMPATIBILITY_DATE, issuerOf, RATE_LIMITS, wranglerConfig } from "./wrangler-config.mjs";

const example = readFileSync(resolve(__dirname, "../wrangler.example.toml"), "utf8");
const setting = (key: string) => example.match(new RegExp(`^${key} = "([^"]*)"`, "m"))?.[1];
/** Each [[ratelimits]] or [[previews.ratelimits]] table's name, id and limit, in order. */
const exampleLimits = (table: string) =>
  example
    .split(/^\[\[/m)
    .filter((part) => part.startsWith(`${table}]]`))
    .map((part) => ({
      name: part.match(/^name = "([^"]+)"/m)?.[1],
      namespace_id: part.match(/^namespace_id = "([^"]+)"/m)?.[1],
      simple: { limit: Number(part.match(/limit = (\d+)/)?.[1]), period: Number(part.match(/period = (\d+)/)?.[1]) },
    }));

const built = wranglerConfig({
  name: "portal",
  workersDev: true,
  previewUrls: true,
  assetsDirectory: "./build/client",
  database: { name: "portal", id: "1" },
  vars: { OIDC_ISSUER: "https://auth.example.org/realms/x" },
});

describe("wrangler.example.toml", () => {
  it("matches what the build writes", () => {
    expect(setting("compatibility_date")).toBe(COMPATIBILITY_DATE);
    expect(setting("main")).toBe(built.main);
    expect(example).toContain(`run_worker_first = ${JSON.stringify(built.assets.run_worker_first)}`);
    const logs = "enabled = true\nlogs = { enabled = true, invocation_logs = false }";
    expect(example).toContain(`[observability]\n${logs}`);
    expect(example).toContain(`[previews.observability]\n${logs}`);
    expect(built.observability).toEqual({ enabled: true, logs: { enabled: true, invocation_logs: false } });
    expect(built.previews.observability).toEqual(built.observability);
    expect(exampleLimits("ratelimits")).toEqual(built.ratelimits);
    expect(exampleLimits("previews.ratelimits")).toEqual(built.previews.ratelimits);
  });
});

describe("RATE_LIMITS", () => {
  it("names every binding with PORTAL_ and keeps the ids unique", () => {
    const ids = built.ratelimits.concat(built.previews.ratelimits).map((limit) => limit.namespace_id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const limit of RATE_LIMITS) expect(limit.name).toMatch(/^PORTAL_RL_/);
  });
});

describe("issuerOf", () => {
  it("drops a trailing slash, which Keycloak's issuer never has", () => {
    expect(issuerOf("https://auth.example.org/realms/x/")).toBe("https://auth.example.org/realms/x");
    expect(issuerOf("https://auth.example.org/realms/x")).toBe("https://auth.example.org/realms/x");
    expect(issuerOf(undefined)).toBe("");
  });
});
