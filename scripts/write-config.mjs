// Runs after `react-router build` (npm run build:cloudflare).
//
// Reads APP_CONFIG (the whole config.json as JSON), validates it and writes:
//   build/client/config.json  only when APP_CONFIG is set
//   build/client/_headers     security headers, CSP and caching
//   build/client/manifest.webmanifest
//                             the web app manifest, named with orgName
//                             (VITE_BASE_PATH)
//   wrangler.jsonc            the Worker: static assets, the content API, its
//                             D1, rate limits and settings, and the same for
//                             Previews (not committed; WORKER_NAME,
//                             WORKERS_DEV, PREVIEW_URLS, D1_DATABASE_ID,
//                             PREVIEW_D1_DATABASE_ID, ADMIN_ROLES, ...)
//   wrangler.preview-migrations.jsonc
//                             the Previews' D1, for `npm run deploy:preview`
//
// Any invalid value fails the build, and so does a missing APP_CONFIG,
// D1_DATABASE_ID, PREVIEW_D1_DATABASE_ID or ADMIN_ROLES on Cloudflare Workers
// Builds (WORKERS_CI is set).

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { configIssues } from "../src/config-schema.ts";
import { webManifest } from "../src/manifest.ts";
import { resolveCommit, resolveVersion } from "./build-env.ts";
import {
  generated,
  OIDC_AUDIENCE,
  previewMigrationsConfig,
  wranglerConfig,
} from "./wrangler-config.mjs";

const CLIENT_DIR = "build/client";
// The Worker's name: WORKER_NAME, else the package name.
const WORKER_NAME =
  process.env.WORKER_NAME || JSON.parse(readFileSync("package.json", "utf8")).name;
/** On unless the variable is false, 0 or off. */
const isOn = (name) =>
  !["false", "0", "off"].includes(String(process.env[name] ?? "").trim().toLowerCase());
// The *.workers.dev URL stays on unless WORKERS_DEV is false, 0 or off.
const WORKERS_DEV = isOn("WORKERS_DEV");
// Preview URLs (<preview>-<worker>.<subdomain>.workers.dev) are set on their
// own: left out, they would follow workers_dev, which production turns off.
const PREVIEW_URLS = isOn("PREVIEW_URLS");

const ANALYTICS_SCRIPT = "https://static.cloudflareinsights.com";
const ANALYTICS_CONNECT = "https://cloudflareinsights.com";

function fail(issues, what = "APP_CONFIG is invalid") {
  console.error(`write-config: ${what}:`);
  for (const issue of issues) console.error(`  - ${issue}`);
  process.exit(1);
}

/** Only a plain https origin may go into the CSP. */
function originOf(value, path, issues) {
  let url;
  try {
    url = new URL(value);
  } catch {
    issues.push(`${path} is not a valid URL`);
    return undefined;
  }
  if (url.protocol !== "https:") {
    issues.push(`${path} must use https`);
    return undefined;
  }
  if (url.username || url.password || /[*'"\s;]/.test(value)) {
    issues.push(`${path} must be a plain https URL`);
    return undefined;
  }
  return url.origin;
}

function readAppConfig() {
  const raw = process.env.APP_CONFIG;
  if (raw === undefined || raw.trim() === "") {
    // A Cloudflare Workers Builds build deploys what it builds: never without config.json.
    if (process.env.WORKERS_CI) fail(["APP_CONFIG is not set in the Workers Builds build variables"]);
    return undefined;
  }

  let config;
  try {
    config = JSON.parse(raw);
  } catch {
    fail(["APP_CONFIG is not valid JSON"]);
  }
  // The same checks the app runs on config.json at start-up, then the
  // deployment's own: every origin the app calls goes into connect-src and
  // must be https. Problems from both are reported together.
  const issues = configIssues(config);
  const origins = new Set();
  const addOrigin = (value, path) => {
    if (typeof value !== "string" || value.trim() === "") return; // reported above
    const origin = originOf(value, path, issues);
    if (origin) origins.add(origin);
  };
  for (const [name, api] of Object.entries(config?.apis ?? {})) {
    addOrigin(api?.baseUrl, `apis.${name}.baseUrl`);
  }
  addOrigin(config?.oidc?.authority, "oidc.authority");

  if (issues.length > 0) fail(issues);
  return { config, origins: [...origins] };
}

/** Hashes of the inline scripts React Router and next-themes put in index.html. */
function inlineScriptHashes(html) {
  const hashes = [];
  for (const match of html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)) {
    const body = match[1];
    if (body.trim() === "") continue;
    hashes.push(`'sha256-${createHash("sha256").update(body).digest("base64")}'`);
  }
  return hashes;
}

function contentSecurityPolicy(connectOrigins, scriptHashes) {
  return [
    "default-src 'none'",
    `script-src 'self' ${[...scriptHashes, ANALYTICS_SCRIPT].join(" ")}`,
    "style-src 'self' 'unsafe-inline'",
    // Avatars come from the OIDC `picture` claim, hosted wherever the identity provider keeps them.
    "img-src 'self' data: https:",
    "font-src 'self'",
    `connect-src 'self' ${[...connectOrigins, ANALYTICS_CONNECT].join(" ")}`,
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

const appConfig = readAppConfig();
// Checked before anything is written, so a bad variable leaves no half-made build.
const worker = readWorkerSettings();
const indexHtml = readFileSync(join(CLIENT_DIR, "index.html"), "utf8");
const csp = contentSecurityPolicy(appConfig?.origins ?? [], inlineScriptHashes(indexHtml));

if (appConfig) {
  writeFileSync(join(CLIENT_DIR, "config.json"), `${JSON.stringify(appConfig.config, null, 2)}\n`);
  console.log(`write-config: wrote ${CLIENT_DIR}/config.json`);
} else {
  console.warn(
    "write-config: APP_CONFIG is not set; config.json is not written and the CSP allows no API or Keycloak origin",
  );
}

const manifest = webManifest({
  orgName: appConfig?.config.orgName,
  basePath: process.env.VITE_BASE_PATH,
});
writeFileSync(join(CLIENT_DIR, "manifest.webmanifest"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`write-config: wrote ${CLIENT_DIR}/manifest.webmanifest`);

const headers = `/*
  Content-Security-Policy: ${csp}
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()

/assets/*
  Cache-Control: public, max-age=31536000, immutable
`;
writeFileSync(join(CLIENT_DIR, "_headers"), headers);
console.log(`write-config: wrote ${CLIENT_DIR}/_headers`);

/** The Worker's settings and D1 databases, from the build variables. */
function readWorkerSettings() {
  const value = (name) => process.env[name]?.trim() || undefined;
  const issues = [];
  const required = (name) => {
    const found = value(name);
    // Only a Workers Builds build deploys; a local or CI build may leave these out.
    if (!found && process.env.WORKERS_CI) issues.push(`${name} is not set in the Workers Builds build variables`);
    return found ?? "";
  };
  const role = /^[^\s:,]+(:[^\s:,]+)?$/;
  const roles = (name) => {
    const list = (value(name) ?? "").split(",").map((entry) => entry.trim()).filter(Boolean);
    const bad = list.filter((entry) => !role.test(entry));
    if (bad.length > 0) issues.push(`${name} has entries that are neither <role> nor <client-id>:<role>: ${bad.join(", ")}`);
    return list.join(",");
  };

  const database = { name: value("D1_DATABASE_NAME") ?? "cmsrobo-portal", id: required("D1_DATABASE_ID") };
  const previewDatabase = {
    name: value("PREVIEW_D1_DATABASE_NAME") ?? "cmsrobo-portal-preview",
    id: required("PREVIEW_D1_DATABASE_ID"),
  };
  if (database.id && database.id === previewDatabase.id) {
    issues.push("PREVIEW_D1_DATABASE_ID must name another D1 than D1_DATABASE_ID: Previews must not write to production data");
  }
  required("ADMIN_ROLES");
  const commit = resolveCommit(process.env);
  const vars = {
    OIDC_ISSUER: appConfig?.config.oidc.authority ?? "",
    OIDC_AUDIENCE,
    ADMIN_ROLES: roles("ADMIN_ROLES"),
    APP_VERSION: resolveVersion(process.env) ?? "dev",
    APP_COMMIT: commit ?? "unknown",
  };
  for (const name of ["ALLOWED_ROLES"]) {
    const list = roles(name);
    if (list) vars[name] = list;
  }
  for (const name of ["OIDC_CLOCK_SKEW", "OIDC_GROUPS_CLAIM", "LOG_LEVEL"]) {
    if (value(name)) vars[name] = value(name);
  }
  if (issues.length > 0) fail(issues, "the Worker's build variables are invalid");
  return { database, previewDatabase, vars };
}

const wrangler = wranglerConfig({
  name: WORKER_NAME,
  workersDev: WORKERS_DEV,
  previewUrls: PREVIEW_URLS,
  assetsDirectory: `./${CLIENT_DIR}`,
  ...worker,
});
writeFileSync("wrangler.jsonc", generated(wrangler, "scripts/write-config.mjs"));
console.log("write-config: wrote wrangler.jsonc");
writeFileSync(
  "wrangler.preview-migrations.jsonc",
  generated(previewMigrationsConfig({ name: WORKER_NAME, ...worker }), "scripts/write-config.mjs"),
);
console.log("write-config: wrote wrangler.preview-migrations.jsonc");
