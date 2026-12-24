import { reactRouter } from "@react-router/dev/vite";
import { defineConfig } from "vite";

import { fillBuildEnv } from "./scripts/build-env.ts";
import { devConfig } from "./scripts/dev-config.ts";
import { lucideIcons } from "./scripts/lucide-icons.ts";
import { manifestFile } from "./scripts/manifest-file.ts";
import { versionFile } from "./scripts/version-file.ts";

export default defineConfig(({ command }) => {
  // Vite reads VITE_* from process.env after this config, so filling them here
  // reaches import.meta.env and version.json.
  if (command === "build") fillBuildEnv(process.env);
  return {
    base: process.env.VITE_BASE_PATH || "/",
    plugins: [reactRouter(), versionFile(), manifestFile(), lucideIcons(), devConfig()],
    // `npm run dev:api` runs the content API (the Worker) here.
    server: { proxy: { "/api": "http://localhost:8787" } },
    resolve: {
      tsconfigPaths: true,
    },
  };
});
