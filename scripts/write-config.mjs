// Runs after `react-router build` (npm run build:cloudflare).
//
// Reads APP_CONFIG (the whole config.json as JSON), validates it and writes:
//   build/client/config.json  only when APP_CONFIG is set
//   build/client/_headers     security headers, CSP and caching
//   wrangler.jsonc            Workers static assets settings (not committed)
//
// Any invalid value fails the build.

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const CLIENT_DIR = "build/client";
const WORKER_NAME = "cmsrobo-portal";
// Raise deliberately, and test, when a newer Workers runtime is needed.
const COMPATIBILITY_DATE = "2026-12-01";

const ANALYTICS_SCRIPT = "https://static.cloudflareinsights.com";
const ANALYTICS_CONNECT = "https://cloudflareinsights.com";

function fail(issues) {
  console.error("write-config: APP_CONFIG is invalid:");
  for (const issue of issues) console.error(`  - ${issue}`);
  process.exit(1);
}

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value) {
  return typeof value === "string" && value.trim() !== "";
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
  if (raw === undefined || raw.trim() === "") return undefined;

  let config;
  try {
    config = JSON.parse(raw);
  } catch {
    fail(["APP_CONFIG is not valid JSON"]);
  }
  if (!isRecord(config)) fail(["APP_CONFIG is not a JSON object"]);

  const issues = [];
  const origins = new Set();

  if ("apiBaseUrl" in config) issues.push("apiBaseUrl is not used; list APIs under apis");
  if (!isRecord(config.apis)) {
    issues.push("apis is missing");
  } else {
    for (const [name, api] of Object.entries(config.apis)) {
      const path = `apis.${name}.baseUrl`;
      if (!isRecord(api) || !nonEmptyString(api.baseUrl)) {
        issues.push(`${path} is missing or empty`);
        continue;
      }
      const origin = originOf(api.baseUrl, path, issues);
      if (origin) origins.add(origin);
    }
  }

  if (!isRecord(config.oidc)) {
    issues.push("oidc is missing");
  } else {
    for (const key of ["authority", "clientId", "scope"]) {
      if (!nonEmptyString(config.oidc[key])) issues.push(`oidc.${key} is missing or empty`);
    }
    if (nonEmptyString(config.oidc.authority)) {
      const origin = originOf(config.oidc.authority, "oidc.authority", issues);
      if (origin) origins.add(origin);
    }
  }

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
    "img-src 'self' data:",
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
  assets: {
    directory: `./${CLIENT_DIR}`,
    not_found_handling: "single-page-application",
  },
};
writeFileSync("wrangler.jsonc", `// Generated by scripts/write-config.mjs; do not edit or commit.\n${JSON.stringify(wrangler, null, 2)}\n`);
console.log("write-config: wrote wrangler.jsonc");
