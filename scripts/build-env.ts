import { execFileSync } from "node:child_process";

// Fills in the build's VITE_APP_COMMIT, VITE_APP_VERSION and VITE_BUILD_DATE
// when the caller did not set them, so a Cloudflare Workers Builds build (which
// only sets WORKERS_CI_COMMIT_SHA) and a local build need no extra variables.

type Env = Record<string, string | undefined>;
type Git = (args: string[]) => string;

const STRICT_RELEASE_TAG = /^v((0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*))$/;

function git(args: string[]): string {
  try {
    return execFileSync("git", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 15_000,
    });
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

/** The version of the one strict vX.Y.Z tag among these names, if exactly one. */
function releaseVersion(tags: string[]): string | undefined {
  const versions = new Set(
    tags.map((tag) => STRICT_RELEASE_TAG.exec(tag.trim())?.[1]).filter((v) => v !== undefined),
  );
  return versions.size === 1 ? [...versions][0] : undefined;
}

/** The tags on origin that point at commit, from `git ls-remote --tags origin`. */
function remoteTagsAt(commit: string, run: Git): string[] {
  return run(["ls-remote", "--tags", "origin"])
    .split("\n")
    .map((line) => line.trim().split(/\s+/))
    .filter(([sha, ref]) => sha === commit && ref?.startsWith("refs/tags/"))
    // An annotated tag is listed twice: as the tag object and, peeled, as `<tag>^{}`.
    .map(([, ref]) => ref.slice("refs/tags/".length).replace(/\^\{\}$/, ""));
}

/**
 * VITE_APP_VERSION, else the version of the one strict vX.Y.Z tag on HEAD.
 * Workers Builds clones without tags, so there it asks origin for the tags
 * on the built commit. With no version, the footer shows the commit.
 */
export function resolveVersion(env: Env, run: Git = git): string | undefined {
  const given = nonEmpty(env.VITE_APP_VERSION);
  if (given) return given;
  const local = releaseVersion(run(["tag", "--points-at", "HEAD"]).split("\n"));
  if (local || !env.WORKERS_CI) return local;
  const commit = resolveCommit(env, run);
  return commit ? releaseVersion(remoteTagsAt(commit, run)) : undefined;
}

/** Sets the missing build variables on env (process.env in vite.config.ts). */
export function fillBuildEnv(env: Env, run: Git = git, now = new Date()): void {
  const commit = resolveCommit(env, run);
  if (commit) env.VITE_APP_COMMIT = commit;
  const version = resolveVersion(env, run);
  if (version) env.VITE_APP_VERSION = version;
  env.VITE_BUILD_DATE = nonEmpty(env.VITE_BUILD_DATE) ?? now.toISOString().replace(/\.\d{3}Z$/, "Z");
}
