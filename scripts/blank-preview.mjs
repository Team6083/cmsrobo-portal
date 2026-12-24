// Bootstrap main without publishing local content or touching D1.
import { writeFileSync } from "node:fs";
import { COMPATIBILITY_DATE } from "./wrangler-config.mjs";

const required = ["APP_CONFIG", "D1_DATABASE_ID", "ADMIN_ROLES", "OIDC_AUDIENCE"];
if (!process.env.WORKERS_CI || process.env.WORKERS_CI_BRANCH !== "main" ||
    required.every((key) => process.env[key]?.trim())) {
  process.exit(1);
}

console.log("Missing main Preview settings. Using a blank Worker without D1.");
writeFileSync("wrangler.jsonc", JSON.stringify({
  name: process.env.WORKER_NAME || "cmsrobo-portal",
  main: "scripts/blank-worker.mjs",
  compatibility_date: COMPATIBILITY_DATE,
  previews: {},
}));
