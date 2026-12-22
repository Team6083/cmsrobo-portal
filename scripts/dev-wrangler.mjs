// For `npm run dev:api`: writes wrangler.dev.jsonc, the Worker with a local
// D1 (Miniflare) and the issuer from config.local.json, so the API runs at
// http://localhost:8787 and `npm run dev` proxies /api to it. Settings that
// differ per developer (ADMIN_ROLES, ALLOWED_ROLES, ...) go in .dev.vars,
// which wrangler reads next to this file. Not committed.

import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";

import { DEFAULT_OIDC_AUDIENCE, generated, issuerOf, wranglerConfig } from "./wrangler-config.mjs";

const CONFIG = "config.local.json";
if (!existsSync(CONFIG)) {
  console.error(`dev-wrangler: ${CONFIG} not found; copy config.example.json to ${CONFIG}`);
  process.exit(1);
}
const { oidc } = JSON.parse(readFileSync(CONFIG, "utf8"));

const local = { name: "cmsrobo-portal-local", id: "local" };
const config = wranglerConfig({
  name: "cmsrobo-portal-dev",
  workersDev: true,
  previewUrls: false,
  assetsDirectory: "./build/client",
  database: local,
  vars: {
    OIDC_ISSUER: issuerOf(oidc?.authority),
    OIDC_AUDIENCE: process.env.OIDC_AUDIENCE?.trim() || DEFAULT_OIDC_AUDIENCE,
    APP_VERSION: "dev",
    APP_COMMIT: "dev",
    LOG_LEVEL: "debug",
  },
});
// `npm run dev` serves the SPA; this Worker only answers the proxied /api.
delete config.assets;
delete config.previews;

writeFileSync("wrangler.dev.jsonc", generated(config, "scripts/dev-wrangler.mjs"));
// The local Cache API outlives restarts; start each run reading D1, so
// content put in with `npm run db:seed` shows at once.
rmSync(".wrangler/state/v3/cache", { recursive: true, force: true });
if (!existsSync(".dev.vars")) {
  console.warn("dev-wrangler: no .dev.vars; set ADMIN_ROLES there (see docs/configuration.md)");
}
