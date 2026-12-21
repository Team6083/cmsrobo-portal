import { readFileSync } from "node:fs";
import type { Plugin } from "vite";

import { webManifest } from "../src/manifest.ts";

/**
 * The web app manifest at <base>manifest.webmanifest. A build emits one named
 * plain Portal, so even `npm run build` alone links to a real manifest;
 * scripts/write-config.mjs then rewrites it with orgName from APP_CONFIG.
 * `npm run dev` serves it with orgName from config.local.json.
 */
export function manifestFile(configFile = "config.local.json"): Plugin {
  let base = "/";
  return {
    name: "manifest-file",
    configResolved(config) {
      base = config.base;
    },
    configureServer(server) {
      // Plugin middleware runs before Vite strips the base, so mount under it.
      server.middlewares.use(`${base}manifest.webmanifest`, (_req, res) => {
        let orgName: string | undefined;
        try {
          orgName = JSON.parse(readFileSync(configFile, "utf8")).orgName;
        } catch {
          // No or broken config.local.json: /config.json reports it.
        }
        res.setHeader("Content-Type", "application/manifest+json");
        res.setHeader("Cache-Control", "no-cache");
        res.end(JSON.stringify(webManifest({ orgName, basePath: base })));
      });
    },
    generateBundle() {
      if (this.environment.name !== "client") return;
      this.emitFile({
        type: "asset",
        fileName: "manifest.webmanifest",
        source: `${JSON.stringify(webManifest({ basePath: base }), null, 2)}\n`,
      });
    },
  };
}
