import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

import { COMPATIBILITY_DATE } from "./scripts/wrangler-config.mjs";

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      main: "./worker/index.ts",
      // Explicit bindings, so the tests read no local wrangler or .dev.vars file.
      miniflare: {
        compatibilityDate: COMPATIBILITY_DATE,
        d1Databases: ["DB"],
        bindings: { TEST_MIGRATIONS: await readD1Migrations(path.join(import.meta.dirname, "migrations")) },
      },
    })),
  ],
  test: {
    name: "worker",
    include: ["worker/**/*.test.ts"],
    setupFiles: ["./worker/test/apply-migrations.ts"],
  },
});
