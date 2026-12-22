// Bearer access tokens from the portal's Keycloak client, checked as the team
// standard's case A: RS256 only, exact iss, aud has OIDC_AUDIENCE, exp/nbf
// within OIDC_CLOCK_SKEW, a sub, and a payload typ of Bearer. Roles and groups
// come from the token on every request and are never cached.

import { createLocalJWKSet, errors, jwtVerify, type JSONWebKeySet, type JWTPayload, type JWTVerifyGetKey } from "jose";

import type { Settings } from "./env";
import { HttpError } from "./http";

/** Who is asking, as their access token says. */
export type Viewer = {
  sub: string;
  name: string | null;
  email: string | null;
  /** Realm roles, and client roles as `<client-id>:<role>`. */
  roles: string[];
  /** Full group paths, such as /members/mechanical. */
  groups: string[];
  isAdmin: boolean;
  /** Admins, and NEWS_ROLES. */
  canEditNews: boolean;
  /** Passes ALLOWED_ROLES (always, when it is unset; always for admins). */
  allowed: boolean;
};

/** The identity provider couldn't give us any key to check tokens with. */
export class UpstreamUnavailable extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UpstreamUnavailable";
  }
}

/** At least this long between two fetches of the JWKS for an unknown kid. */
const REFETCH_INTERVAL_MS = 60_000;
/** Keys older than this are refreshed when next used; the old ones stay if that fails. */
const MAX_AGE_MS = 10 * 60_000;
const FETCH_TIMEOUT_MS = 5_000;

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

type KeyCache = {
  getKey?: JWTVerifyGetKey;
  fetchedAt: number;
  lastAttempt: number;
  pending?: Promise<void>;
};

/**
 * Keys from the issuer's discovery document, fetched the first time a token
 * is checked and cached in this isolate. A Worker has no process-wide memory,
 * so the 1-minute spacing between refetches holds per isolate.
 */
export function remoteKeySource(issuer: string, fetcher: Fetch = (input, init) => fetch(input, init)) {
  const cache: KeyCache = { fetchedAt: 0, lastAttempt: 0 };

  async function load(): Promise<void> {
    cache.lastAttempt = Date.now();
    const get = async (url: string) => {
      const response = await fetcher(url, {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`${url} answered ${response.status}`);
      return (await response.json()) as unknown;
    };
    const discovery = (await get(`${issuer.replace(/\/+$/, "")}/.well-known/openid-configuration`)) as {
      issuer?: unknown;
      jwks_uri?: unknown;
    };
    if (discovery.issuer !== issuer || typeof discovery.jwks_uri !== "string") {
      throw new Error("the discovery document names another issuer or no jwks_uri");
    }
    const jwks = (await get(discovery.jwks_uri)) as JSONWebKeySet;
    const keys = Array.isArray(jwks.keys) ? jwks.keys.filter((key) => key.use === "sig") : [];
    if (keys.length === 0) throw new Error("the JWKS has no signing keys");
    cache.getKey = createLocalJWKSet({ keys });
    cache.fetchedAt = Date.now();
  }

  /** Loads once even when many requests ask at the same time; failures keep the old keys. */
  async function refresh(): Promise<void> {
    cache.pending ??= load()
      .catch((error: unknown) => {
        if (!cache.getKey) {
          throw new UpstreamUnavailable(`No signing keys from the identity provider: ${String(error)}`);
        }
      })
      .finally(() => {
        cache.pending = undefined;
      });
    return cache.pending;
  }

  const getKey: JWTVerifyGetKey = async (header, token) => {
    const now = Date.now();
    const mayFetch = () => cache.pending !== undefined || Date.now() - cache.lastAttempt >= REFETCH_INTERVAL_MS;
    if (!cache.getKey) {
      if (!mayFetch()) throw new UpstreamUnavailable("No signing keys from the identity provider yet");
      await refresh();
    } else if (now - cache.fetchedAt > MAX_AGE_MS && mayFetch()) {
      await refresh();
    }
    try {
      return await cache.getKey!(header, token);
    } catch (error) {
      if (!(error instanceof errors.JWKSNoMatchingKey)) throw error;
      // A new kid: the IdP may have rotated its keys. Look again, but not more than once a minute.
      if (!mayFetch()) throw error;
      await refresh();
      return cache.getKey!(header, token);
    }
  };
  return getKey;
}

/** The token from `Authorization: Bearer <token>`; undefined without the header. */
export function bearerToken(request: Request): string | undefined {
  const header = request.headers.get("Authorization");
  if (header === null) return undefined;
  const match = /^Bearer\s+([A-Za-z0-9._~+/=-]+)\s*$/i.exec(header);
  if (!match) throw unauthenticated("Send the access token as Authorization: Bearer <token>");
  return match[1];
}

const unauthenticated = (message = "The access token is missing, invalid or expired") =>
  new HttpError(401, "unauthenticated", message);

/**
 * A token that was good but has expired: jose checks the signature before the
 * claims, so this came from Keycloak. 401 like any other, so the SPA renews,
 * but it doesn't count toward the bad-token limit.
 */
export class ExpiredToken extends HttpError {
  constructor() {
    super(401, "unauthenticated", "The access token has expired");
  }
}

/** Realm roles and `<client-id>:<role>` for client roles, as oauth2-proxy's --allowed-role reads them. */
export function tokenRoles(payload: JWTPayload): string[] {
  const roles = new Set<string>();
  const realm = (payload.realm_access as { roles?: unknown } | undefined)?.roles;
  if (Array.isArray(realm)) for (const role of realm) if (typeof role === "string") roles.add(role);
  const resources = payload.resource_access;
  if (resources && typeof resources === "object") {
    for (const [client, access] of Object.entries(resources as Record<string, { roles?: unknown }>)) {
      if (Array.isArray(access?.roles)) {
        for (const role of access.roles) if (typeof role === "string") roles.add(`${client}:${role}`);
      }
    }
  }
  return [...roles];
}

export function tokenGroups(payload: JWTPayload, claim: string): string[] {
  const value = payload[claim];
  return Array.isArray(value) ? value.filter((group): group is string => typeof group === "string") : [];
}

/** Whether the roles include one the list names. */
export const hasAnyRole = (roles: readonly string[], wanted: readonly string[]) =>
  wanted.some((role) => roles.includes(role));

/** Whether the groups include the wanted one, or a group under it. */
export const inAnyGroup = (groups: readonly string[], wanted: readonly string[]) =>
  wanted.some((want) => groups.some((group) => group === want || group.startsWith(`${want}/`)));

/** Checks the token; 401 when it is not good, 503 when no key could be had. */
export async function verifyAccessToken(token: string, settings: Settings, getKey: JWTVerifyGetKey): Promise<Viewer> {
  let payload: JWTPayload;
  try {
    ({ payload } = await jwtVerify(token, getKey, {
      issuer: settings.issuer,
      audience: settings.audience,
      algorithms: ["RS256"],
      clockTolerance: settings.clockSkewSeconds,
      requiredClaims: ["sub", "exp"],
    }));
  } catch (error) {
    if (error instanceof UpstreamUnavailable) {
      throw new HttpError(503, "upstream_unavailable", "Couldn't reach the identity provider to check the token");
    }
    if (error instanceof errors.JWTExpired) throw new ExpiredToken();
    if (error instanceof errors.JOSEError) throw unauthenticated();
    throw error;
  }
  // The payload's typ, not the header's: refuses ID, Refresh and Offline tokens.
  if (payload.typ !== "Bearer") throw unauthenticated("Send an access token");
  if (typeof payload.sub !== "string" || payload.sub === "") throw unauthenticated();

  const roles = tokenRoles(payload);
  const isAdmin = hasAnyRole(roles, settings.adminRoles);
  return {
    sub: payload.sub,
    name: typeof payload.name === "string" ? payload.name : null,
    email: typeof payload.email === "string" ? payload.email : null,
    roles,
    groups: tokenGroups(payload, settings.groupsClaim),
    isAdmin,
    canEditNews: isAdmin || hasAnyRole(roles, settings.newsRoles),
    allowed: isAdmin || settings.allowedRoles.length === 0 || hasAnyRole(roles, settings.allowedRoles),
  };
}
