import { readFileSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

const PORT = 4173;

export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  // The production build, with the CSP and headers write-config.mjs writes.
  webServer: {
    command: "npm run build:cloudflare && node e2e/serve.mjs",
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    env: {
      PORT: String(PORT),
      VITE_APP_COMMIT: "0000000000000000000000000000000000000000",
      APP_CONFIG: readFileSync("e2e/app-config.json", "utf8"),
    },
  },
});
