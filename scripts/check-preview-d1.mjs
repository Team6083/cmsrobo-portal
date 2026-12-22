// Runs first in `npm run deploy:preview`: refuses to migrate or deploy a
// Preview whose D1 is the one production uses, so a branch never writes to
// production data.
//
// No branch name or extra variable decides what is production: it asks
// Cloudflare which versions production serves (`wrangler deployments status`)
// and which D1 they are bound to (`wrangler versions view`), and compares with
// the D1 this build's wrangler.jsonc gives Previews. A Worker with no
// deployment yet has no production D1 to compare with, so that passes.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/** The D1 ids a version's bindings name (the API calls the field id). */
export function d1Ids(version) {
  return (version?.resources?.bindings ?? [])
    .filter((binding) => binding.type === "d1")
    .map((binding) => binding.id ?? binding.database_id)
    .filter(Boolean);
}

/** A message for the build log when the Preview's D1 is production's, else undefined. */
export function previewD1Problem(previewId, productionIds) {
  if (!previewId) return "wrangler.jsonc gives Previews no D1 id: set D1_DATABASE_ID in the Preview build variables";
  if (productionIds.includes(previewId)) {
    return `D1_DATABASE_ID in the Preview build variables (${previewId}) is the D1 production uses: give Previews their own D1, or a branch writes to production data`;
  }
  return undefined;
}

/** The Previews' D1 id in a generated wrangler.jsonc (a // line, then JSON). */
export function previewIdIn(jsonc) {
  const json = jsonc.replace(/^\s*\/\/.*$/gm, "");
  return JSON.parse(json).previews?.d1_databases?.[0]?.database_id;
}

function wrangler(args) {
  return execFileSync("npx", ["wrangler", ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, WRANGLER_HIDE_BANNER: "true" },
  });
}

function productionD1() {
  let deployment;
  try {
    deployment = JSON.parse(wrangler(["deployments", "status", "--json"]));
  } catch (error) {
    const output = `${error.stdout ?? ""}${error.stderr ?? ""}`;
    if (/has no deployments/.test(output)) return [];
    throw new Error(`couldn't read production's deployment:\n${output || error.message}`, { cause: error });
  }
  return deployment.versions.flatMap(({ version_id: id }) =>
    d1Ids(JSON.parse(wrangler(["versions", "view", id, "--json"]))),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const previewId = previewIdIn(readFileSync("wrangler.jsonc", "utf8"));
    const productionIds = productionD1();
    const problem = previewD1Problem(previewId, productionIds);
    if (problem) {
      console.error(`check-preview-d1: ${problem}`);
      process.exit(1);
    }
    console.log(
      productionIds.length === 0
        ? "check-preview-d1: production has no D1 yet; nothing to compare with"
        : "check-preview-d1: the Previews' D1 is not production's",
    );
  } catch (error) {
    console.error(`check-preview-d1: ${error.message}`);
    process.exit(1);
  }
}
