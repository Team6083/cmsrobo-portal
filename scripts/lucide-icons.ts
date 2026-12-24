import { cpSync, createReadStream, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";

const PACKAGE = "node_modules/lucide-static";

/**
 * Serves lucide-static's SVGs, one file per icon, at
 * <base>assets/lucide-<version>/<name>.svg, where src/services.tsx looks for
 * them. A page loads only the icons it shows. Under /assets/ they are cached
 * for good, so the version is in the path.
 */
export function lucideIcons(): Plugin {
  const { version } = JSON.parse(readFileSync(join(PACKAGE, "package.json"), "utf8")) as { version: string };
  const directory = `assets/lucide-${version}`;
  let base = "/";
  return {
    name: "lucide-icons",
    configResolved(config) {
      base = config.base;
    },
    configureServer(server) {
      server.middlewares.use(`${base}${directory}`, (req, res, next) => {
        const name = /^\/([a-z0-9-]+)\.svg(\?|$)/.exec(req.url ?? "")?.[1];
        const file = join(PACKAGE, "icons", `${name}.svg`);
        if (!name || !existsSync(file)) return next();
        res.setHeader("Content-Type", "image/svg+xml");
        createReadStream(file).pipe(res);
      });
    },
    // Copied rather than emitted: Vite would list every one of them in the build's output.
    writeBundle({ dir }) {
      if (this.environment.name !== "client" || !dir) return;
      cpSync(join(PACKAGE, "icons"), join(dir, directory), { recursive: true });
      cpSync(join(PACKAGE, "LICENSE"), join(dir, directory, "LICENSE"));
    },
  };
}
