import { existsSync, readFileSync } from "node:fs";
import type { Plugin } from "vite";

/** In `npm run dev`, serves config.local.json (not committed) at /config.json. */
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
    },
  };
}
