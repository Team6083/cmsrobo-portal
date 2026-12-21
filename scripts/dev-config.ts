import { existsSync, readFileSync } from "node:fs";
import type { Plugin } from "vite";

import { webManifest } from "../src/manifest.ts";

/**
 * In `npm run dev`, serves config.local.json (not committed) at /config.json,
 * and the web app manifest that scripts/write-config.mjs writes in a build.
 */
export function devConfig(file = "config.local.json"): Plugin {
  return {
    name: "dev-config",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/config.json", (_req, res) => {
        if (!existsSync(file)) {
          res.statusCode = 404;
          res.end(`${file} not found; copy config.example.json to ${file}`);
          return;
        }
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Cache-Control", "no-cache");
        res.end(readFileSync(file));
      });
      server.middlewares.use("/manifest.webmanifest", (_req, res) => {
        let orgName: string | undefined;
        try {
          orgName = JSON.parse(readFileSync(file, "utf8")).orgName;
        } catch {
          // No or broken config.local.json: /config.json reports it.
        }
        const manifest = webManifest({ orgName, basePath: server.config.base });
        res.setHeader("Content-Type", "application/manifest+json");
        res.setHeader("Cache-Control", "no-cache");
        res.end(JSON.stringify(manifest));
      });
    },
  };
}
