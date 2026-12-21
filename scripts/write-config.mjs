// Runs after `react-router build` (npm run build:cloudflare).
//
// Reads APP_CONFIG (the whole config.json as JSON), validates it and writes:
//   build/client/config.json  only when APP_CONFIG is set
//   build/client/_headers     security headers, CSP and caching
//   build/client/manifest.webmanifest
//                             the web app manifest, named with orgName
//                             (VITE_BASE_PATH)
//   wrangler.jsonc            Workers static assets settings (not committed;
//                             WORKER_NAME, WORKERS_DEV, PREVIEW_URLS)
//
// Any invalid value fails the build, and so does a missing APP_CONFIG on
// Cloudflare Workers Builds (WORKERS_CI is set).

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { configIssues } from "../src/config-schema.ts";
import { webManifest } from "../src/manifest.ts";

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
// Raise deliberately, and test, when a newer Workers runtime is needed.
const COMPATIBILITY_DATE = "2026-12-01";

const ANALYTICS_SCRIPT = "https://static.cloudflareinsights.com";
const ANALYTICS_CONNECT = "https://cloudflareinsights.com";

function fail(issues) {
  console.error("write-config: APP_CONFIG is invalid:");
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

const wrangler = {
  $schema: "node_modules/wrangler/config-schema.json",
  name: WORKER_NAME,
  compatibility_date: COMPATIBILITY_DATE,
  workers_dev: WORKERS_DEV,
  preview_urls: PREVIEW_URLS,
  assets: {
    directory: `./${CLIENT_DIR}`,
    not_found_handling: "single-page-application",
  },
  // `npx wrangler preview` (Workers Builds on non-production branches) needs
  // this block. The app has no bindings, so Previews need no settings of their own.
  previews: {},
};
writeFileSync("wrangler.jsonc", `// Generated by scripts/write-config.mjs; do not edit or commit.\n${JSON.stringify(wrangler, null, 2)}\n`);
console.log("write-config: wrote wrangler.jsonc");
