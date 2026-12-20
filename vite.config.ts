import { reactRouter } from "@react-router/dev/vite";
import { defineConfig } from "vite";

import { fillBuildEnv } from "./scripts/build-env.ts";
import { devConfig } from "./scripts/dev-config.ts";
import { versionFile } from "./scripts/version-file.ts";

export default defineConfig(({ command }) => {
  // Vite reads VITE_* from process.env after this config, so filling them here
  // reaches import.meta.env and version.json.
  if (command === "build") fillBuildEnv(process.env);
  return {
    base: process.env.VITE_BASE_PATH || "/",
    plugins: [reactRouter(), versionFile(), devConfig()],
    resolve: {
      tsconfigPaths: true,
    },
  };
});
