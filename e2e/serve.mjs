// Serves build/client the way Workers static assets does for this app:
// files as they are, anything else falls back to index.html, and the
// headers from _headers. The content API (worker/, tested on its own)
// answers from e2e/content.json. Only for the end-to-end tests.
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";

const DIR = "build/client";
const PORT = Number(process.env.PORT ?? 4173);
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
};

// Only the /* block's headers; enough for these tests.
const headers = Object.fromEntries(
  readFileSync(join(DIR, "_headers"), "utf8")
    .split(/\n\n/)[0]
    .split("\n")
    .slice(1)
    .map((line) => line.trim().split(/: (.*)/s).slice(0, 2)),
);

const CONTENT = JSON.parse(readFileSync("e2e/content.json", "utf8"));
const API = { "/api/v1/services": "services", "/api/v1/news": "news", "/api/v1/me": "me" };

createServer((req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname));
  if (path.startsWith("/api/")) {
    const body = CONTENT[API[path]];
    res.statusCode = body ? 200 : 404;
    res.setHeader("Content-Type", "application/json");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.end(JSON.stringify(body ?? { error: { code: "not_found", message: "Not found" } }));
    return;
  }
  let file = join(DIR, path);
  if (!file.startsWith(DIR) || !existsSync(file) || statSync(file).isDirectory()) {
    file = join(DIR, "index.html");
  }
  for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
  res.setHeader("Content-Type", TYPES[extname(file)] ?? "application/octet-stream");
  res.end(readFileSync(file));
}).listen(PORT);
