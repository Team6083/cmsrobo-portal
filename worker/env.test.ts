import { describe, expect, it } from "vitest";

import { parseDuration, parseList, readSettings, type Env } from "./env";

describe("parseDuration", () => {
  it("reads Go durations, and days", () => {
    expect(parseDuration("60s")).toBe(60);
    expect(parseDuration("2m")).toBe(120);
    expect(parseDuration("1m30s")).toBe(90);
    expect(parseDuration("1d")).toBe(86400);
    expect(parseDuration("0")).toBe(0);
  });

  it("refuses anything else", () => {
    for (const value of ["60", "1 m", "abc", "1x", ""]) expect(parseDuration(value)).toBeUndefined();
  });
});

describe("parseList", () => {
  it("splits on commas and trims", () => {
    expect(parseList(" a, b ,, c:d ")).toEqual(["a", "b", "c:d"]);
    expect(parseList(undefined)).toEqual([]);
  });
});

describe("readSettings", () => {
  const binding = {} as never;
  const base = {
    DB: binding,
    PORTAL_RL_SERVICES_TW: binding,
    PORTAL_RL_SERVICES_OTHER: binding,
    PORTAL_RL_NEWS_TW: binding,
    PORTAL_RL_NEWS_OTHER: binding,
    PORTAL_RL_WRITE: binding,
    PORTAL_RL_BAD_TOKEN: binding,
    PORTAL_RL_SEARCH: binding,
    OIDC_ISSUER: "https://auth.example.test/realms/team",
    OIDC_AUDIENCE: "cmsrobo-portal-api",
    ADMIN_ROLES: "cmsrobo-portal-api:admin",
  } as Env;

  it("fills in the defaults", () => {
    expect(readSettings(base)).toEqual({
      settings: expect.objectContaining({
        clockSkewSeconds: 60,
        groupsClaim: "groups",
        allowedRoles: [],
        logLevel: "info",
        version: "dev",
        commit: "unknown",
      }),
    });
  });

  it("lists every problem at once, treating empty strings as unset", () => {
    const result = readSettings({
      ...base,
      DB: undefined as never,
      OIDC_AUDIENCE: " ",
      OIDC_CLOCK_SKEW: "soon",
      NEWS_ROLES: "x:y:z",
      ALLOWED_ROLES: "a b",
    });
    expect(result).toEqual({
      issues: [
        "DB binding is missing",
        "OIDC_AUDIENCE is not set",
        "OIDC_CLOCK_SKEW must be a duration such as 60s or 2m",
        "NEWS_ROLES has entries that are neither <role> nor <client-id>:<role>: x:y:z",
        "ALLOWED_ROLES has entries that are neither <role> nor <client-id>:<role>: a b",
      ],
    });
  });
});
