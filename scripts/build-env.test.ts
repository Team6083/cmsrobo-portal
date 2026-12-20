// @vitest-environment node
import { fillBuildEnv, resolveCommit, resolveVersion } from "./build-env.ts";

const SHA = "1111111111111111111111111111111111111111";

/** A fake git that answers rev-parse HEAD, tag --points-at HEAD and ls-remote --tags. */
function fakeGit({ head = "", tags = "", remote = "" }: { head?: string; tags?: string; remote?: string }) {
  return (args: string[]) =>
    ({ "rev-parse": head, tag: tags, "ls-remote": remote })[args[0]] ?? "";
}

describe("resolveCommit", () => {
  it("prefers VITE_APP_COMMIT", () => {
    expect(
      resolveCommit({ VITE_APP_COMMIT: "a", WORKERS_CI_COMMIT_SHA: "b" }, fakeGit({ head: "c" })),
    ).toBe("a");
  });

  it("falls back to the Workers Builds commit, then git HEAD", () => {
    expect(resolveCommit({ WORKERS_CI_COMMIT_SHA: "b" }, fakeGit({ head: "c" }))).toBe("b");
    expect(resolveCommit({ VITE_APP_COMMIT: " " }, fakeGit({ head: `${SHA}\n` }))).toBe(SHA);
  });

  it("gives nothing without git", () => {
    expect(resolveCommit({}, fakeGit({}))).toBeUndefined();
  });
});

describe("resolveVersion", () => {
  it("prefers VITE_APP_VERSION", () => {
    expect(resolveVersion({ VITE_APP_VERSION: "2.0.0" }, fakeGit({ tags: "v1.0.0\n" }))).toBe("2.0.0");
  });

  it("reads a strict release tag on HEAD", () => {
    expect(resolveVersion({}, fakeGit({ tags: "v1.2.3\n" }))).toBe("1.2.3");
  });

  it("ignores pre-release, malformed and other tags", () => {
    expect(resolveVersion({}, fakeGit({ tags: "v1.2.3-rc.1\nv01.2.3\nlatest\n" }))).toBeUndefined();
    expect(resolveVersion({}, fakeGit({ tags: "v1.2.3-rc.1\nv1.2.3\n" }))).toBe("1.2.3");
  });

  it("on Workers Builds, which clones without tags, reads the tags on origin", () => {
    const OTHER = "2222222222222222222222222222222222222222";
    const remote = [
      `${OTHER}\trefs/tags/v1.0.0`,
      `${SHA}\trefs/tags/v1.2.3`,
      `${OTHER}\trefs/tags/v1.3.0`,
      `${SHA}\trefs/tags/v1.3.0^{}`,
    ].join("\n");
    const ci = { WORKERS_CI: "1", WORKERS_CI_COMMIT_SHA: SHA };
    // v1.2.3 (lightweight) and v1.3.0 (annotated, peeled to SHA) both point at the commit.
    expect(resolveVersion(ci, fakeGit({ remote }))).toBeUndefined();
    expect(resolveVersion(ci, fakeGit({ remote: remote.split("\n").slice(0, 2).join("\n") }))).toBe(
      "1.2.3",
    );
    expect(resolveVersion(ci, fakeGit({ remote: remote.split("\n").slice(2).join("\n") }))).toBe(
      "1.3.0",
    );
  });

  it("asks origin only on Workers Builds, and gives nothing when it can't", () => {
    const remote = `${SHA}\trefs/tags/v1.2.3`;
    expect(resolveVersion({ WORKERS_CI_COMMIT_SHA: SHA }, fakeGit({ remote }))).toBeUndefined();
    expect(resolveVersion({ WORKERS_CI: "1", WORKERS_CI_COMMIT_SHA: SHA }, fakeGit({}))).toBeUndefined();
  });

  it("gives nothing when HEAD has no tag or two release tags", () => {
    expect(resolveVersion({}, fakeGit({}))).toBeUndefined();
    expect(resolveVersion({}, fakeGit({ tags: "v1.0.0\nv1.0.1\n" }))).toBeUndefined();
  });
});

describe("fillBuildEnv", () => {
  const now = new Date("2026-12-20T08:09:10.123Z");

  it("fills in what is missing", () => {
    const env: Record<string, string | undefined> = { WORKERS_CI_COMMIT_SHA: SHA };
    fillBuildEnv(env, fakeGit({ tags: "v1.2.3" }), now);
    expect(env).toMatchObject({
      VITE_APP_COMMIT: SHA,
      VITE_APP_VERSION: "1.2.3",
      VITE_BUILD_DATE: "2026-12-20T08:09:10Z",
    });
  });

  it("keeps what the caller set", () => {
    const env = { VITE_APP_COMMIT: "a", VITE_APP_VERSION: "9.9.9", VITE_BUILD_DATE: "then" };
    fillBuildEnv(env, fakeGit({ head: "c", tags: "v1.0.0" }), now);
    expect(env).toEqual({ VITE_APP_COMMIT: "a", VITE_APP_VERSION: "9.9.9", VITE_BUILD_DATE: "then" });
  });

  it("leaves the commit and version unset when nothing gives them", () => {
    const env: Record<string, string | undefined> = {};
    fillBuildEnv(env, fakeGit({}), now);
    expect(env.VITE_APP_COMMIT).toBeUndefined();
    expect(env.VITE_APP_VERSION).toBeUndefined();
  });
});
