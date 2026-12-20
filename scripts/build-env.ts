import { execFileSync } from "node:child_process";

// Fills in the build's VITE_APP_COMMIT, VITE_APP_VERSION and VITE_BUILD_DATE
// when the caller did not set them, so a Cloudflare Workers Builds build (which
// only sets WORKERS_CI_COMMIT_SHA) and a local build need no extra variables.

type Env = Record<string, string | undefined>;
type Git = (args: string[]) => string;

const STRICT_RELEASE_TAG = /^v((0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*))$/;

function git(args: string[]): string {
  try {
    return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    return "";
  }
}

const nonEmpty = (value: string | undefined) => (value?.trim() ? value.trim() : undefined);

/** VITE_APP_COMMIT, else Workers Builds' WORKERS_CI_COMMIT_SHA, else git HEAD. */
export function resolveCommit(env: Env, run: Git = git): string | undefined {
  return (
    nonEmpty(env.VITE_APP_COMMIT) ??
    nonEmpty(env.WORKERS_CI_COMMIT_SHA) ??
    nonEmpty(run(["rev-parse", "HEAD"]))
  );
}

/**
 * VITE_APP_VERSION, else the version of the one strict vX.Y.Z tag on HEAD.
 * A clone without tags gives no version, and the footer shows the commit.
 */
export function resolveVersion(env: Env, run: Git = git): string | undefined {
  const given = nonEmpty(env.VITE_APP_VERSION);
  if (given) return given;
  const versions = run(["tag", "--points-at", "HEAD"])
    .split("\n")
    .map((tag) => STRICT_RELEASE_TAG.exec(tag.trim())?.[1])
    .filter((version) => version !== undefined);
  return versions.length === 1 ? versions[0] : undefined;
}

/** Sets the missing build variables on env (process.env in vite.config.ts). */
export function fillBuildEnv(env: Env, run: Git = git, now = new Date()): void {
  const commit = resolveCommit(env, run);
  if (commit) env.VITE_APP_COMMIT = commit;
  const version = resolveVersion(env, run);
  if (version) env.VITE_APP_VERSION = version;
  env.VITE_BUILD_DATE = nonEmpty(env.VITE_BUILD_DATE) ?? now.toISOString().replace(/\.\d{3}Z$/, "Z");
}
