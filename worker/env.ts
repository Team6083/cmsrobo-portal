// The Worker's bindings and settings, and their checks. Workers have no
// start-up, so every request checks the settings; with any problem the
// request gets 500 config_error and the log lists every bad key.

export interface Env {
  DB: D1Database;
  ASSETS?: Fetcher;
  PORTAL_RL_SERVICES_TW: RateLimit;
  PORTAL_RL_SERVICES_OTHER: RateLimit;
  PORTAL_RL_NEWS_TW: RateLimit;
  PORTAL_RL_NEWS_OTHER: RateLimit;
  PORTAL_RL_WRITE: RateLimit;
  PORTAL_RL_BAD_TOKEN: RateLimit;
  PORTAL_RL_SEARCH: RateLimit;
  OIDC_ISSUER?: string;
  OIDC_AUDIENCE?: string;
  OIDC_CLOCK_SKEW?: string;
  OIDC_GROUPS_CLAIM?: string;
  ADMIN_ROLES?: string;
  NEWS_ROLES?: string;
  ALLOWED_ROLES?: string;
  LOG_LEVEL?: string;
  WIKI_URL?: string;
  WIKI_SITE_ID?: string;
  /** A secret, not one of the generated vars. */
  WIKI_API_KEY?: string;
  APP_VERSION?: string;
  APP_COMMIT?: string;
}

export const LOG_LEVELS = ["debug", "info", "warn", "error"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export type Settings = {
  issuer: string;
  audience: string;
  clockSkewSeconds: number;
  groupsClaim: string;
  adminRoles: string[];
  /** Who may manage news besides admins. Empty: admins only. */
  newsRoles: string[];
  /** Empty: no restriction. */
  allowedRoles: string[];
  logLevel: LogLevel;
  version: string;
  commit: string;
};

const BINDINGS = [
  "DB",
  "PORTAL_RL_SERVICES_TW",
  "PORTAL_RL_SERVICES_OTHER",
  "PORTAL_RL_NEWS_TW",
  "PORTAL_RL_NEWS_OTHER",
  "PORTAL_RL_WRITE",
  "PORTAL_RL_BAD_TOKEN",
  "PORTAL_RL_SEARCH",
] as const;

const DURATION_UNITS: Record<string, number> = { ms: 0.001, s: 1, m: 60, h: 3600, d: 86400 };

/** Seconds in a Go duration such as "60s", "1m30s" or "2m"; `d` for days too. */
export function parseDuration(value: string): number | undefined {
  if (value === "0") return 0;
  const parts = [...value.matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h|d)/g)];
  if (parts.length === 0 || parts.map((part) => part[0]).join("") !== value) return undefined;
  return parts.reduce((total, [, amount, unit]) => total + Number(amount) * DURATION_UNITS[unit], 0);
}

const ROLE = /^[^\s:,]+(:[^\s:,]+)?$/;

/** A comma-separated list with the spaces trimmed; empty entries dropped. */
export function parseList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry !== "");
}

/** Empty strings count as unset, as the team standard says. */
const setting = (value: string | undefined) => (value === undefined || value.trim() === "" ? undefined : value.trim());

/** The settings, or every problem with them. */
export function readSettings(env: Env): { settings: Settings } | { issues: string[] } {
  const issues: string[] = [];
  const record = env as unknown as Record<string, unknown>;
  for (const name of BINDINGS) {
    if (!record[name]) issues.push(`${name} binding is missing`);
  }

  const issuer = setting(env.OIDC_ISSUER);
  if (!issuer) issues.push("OIDC_ISSUER is not set");
  else if (!/^https?:\/\//.test(issuer)) issues.push("OIDC_ISSUER must be an http(s) URL");

  const audience = setting(env.OIDC_AUDIENCE);
  if (!audience) issues.push("OIDC_AUDIENCE is not set");

  const skewText = setting(env.OIDC_CLOCK_SKEW) ?? "60s";
  const clockSkewSeconds = parseDuration(skewText);
  if (clockSkewSeconds === undefined) issues.push("OIDC_CLOCK_SKEW must be a duration such as 60s or 2m");

  const adminRoles = parseList(env.ADMIN_ROLES);
  if (adminRoles.length === 0) issues.push("ADMIN_ROLES is not set");
  const newsRoles = parseList(env.NEWS_ROLES);
  const allowedRoles = parseList(env.ALLOWED_ROLES);
  for (const [name, roles] of [
    ["ADMIN_ROLES", adminRoles],
    ["NEWS_ROLES", newsRoles],
    ["ALLOWED_ROLES", allowedRoles],
  ] as const) {
    const bad = roles.filter((role) => !ROLE.test(role));
    if (bad.length > 0) issues.push(`${name} has entries that are neither <role> nor <client-id>:<role>: ${bad.join(", ")}`);
  }

  const logLevel = (setting(env.LOG_LEVEL) ?? "info") as LogLevel;
  if (!LOG_LEVELS.includes(logLevel)) issues.push(`LOG_LEVEL must be one of ${LOG_LEVELS.join(", ")}`);

  if (issues.length > 0) return { issues };
  return {
    settings: {
      issuer: issuer!,
      audience: audience!,
      clockSkewSeconds: clockSkewSeconds!,
      groupsClaim: setting(env.OIDC_GROUPS_CLAIM) ?? "groups",
      adminRoles,
      newsRoles,
      allowedRoles,
      logLevel,
      version: setting(env.APP_VERSION) ?? "dev",
      commit: setting(env.APP_COMMIT) ?? "unknown",
    },
  };
}

export type WikiSettings = {
  /** Without a trailing slash. */
  url: string;
  siteId: string;
  apiKey: string;
};

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/**
 * The wiki search's settings, or every problem with them. Apart from
 * readSettings: a wiki not (or half) set up fails that search alone, not the
 * home page.
 */
export function readWikiSettings(env: Env): { wiki: WikiSettings } | { issues: string[] } {
  const issues: string[] = [];
  const url = setting(env.WIKI_URL);
  if (!url) issues.push("WIKI_URL is not set");
  else if (!/^https?:\/\//.test(url)) issues.push("WIKI_URL must be an http(s) URL");
  const siteId = setting(env.WIKI_SITE_ID);
  if (!siteId) issues.push("WIKI_SITE_ID is not set");
  else if (!UUID.test(siteId)) issues.push("WIKI_SITE_ID must be the site's UUID");
  const apiKey = setting(env.WIKI_API_KEY);
  if (!apiKey) issues.push("WIKI_API_KEY is not set");
  if (issues.length > 0) return { issues };
  return { wiki: { url: url!.replace(/\/+$/, ""), siteId: siteId!, apiKey: apiKey! } };
}
