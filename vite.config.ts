import { reactRouter } from "@react-router/dev/vite";
import { defineConfig } from "vite";

import { devConfig } from "./scripts/dev-config.ts";
import { versionFile } from "./scripts/version-file.ts";

export default defineConfig({
  base: process.env.VITE_BASE_PATH || "/",
  plugins: [reactRouter(), versionFile(), devConfig()],
  resolve: {
    tsconfigPaths: true,
  },
});
