// Calls the API the way index.ts does, with a local key pair standing in for
// Keycloak, counting rate limiters and an in-memory cache.

import { env } from "cloudflare:workers";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK, type JWTPayload } from "jose";
import { vi } from "vitest";

import { handle, type Deps } from "../app";
import type { ContentCache } from "../cache";
import type { Env } from "../env";

export const ISSUER = "https://auth.example.test/realms/team";
export const AUDIENCE = "cmsrobo-portal-api";
export const ADMIN_ROLE = "cmsrobo-portal-api:admin";
export const ORIGIN = "https://portal.example.test";

const { privateKey, publicKey } = await generateKeyPair("RS256");
const publicJwk: JWK = { ...(await exportJWK(publicKey)), kid: "test-key", use: "sig", alg: "RS256" };
export const JWKS = { keys: [publicJwk] };

/** Signs an access token; claims override the defaults. */
export async function token(claims: JWTPayload = {}, options: { kid?: string; key?: CryptoKey } = {}) {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({
    iss: ISSUER,
    aud: [AUDIENCE, "account"],
    sub: "user-1",
    typ: "Bearer",
    iat: now,
    exp: now + 300,
    name: "Ada Lovelace",
    email: "ada@example.test",
    ...claims,
  })
    .setProtectedHeader({ alg: "RS256", kid: options.kid ?? "test-key" })
    .sign(options.key ?? privateKey);
}

export const adminToken = (claims: JWTPayload = {}) =>
  token({ resource_access: { [AUDIENCE]: { roles: ["admin"] } }, ...claims });

/** NEWS_ROLE: may manage the news, not the services. */
export const NEWS_ROLE = `${AUDIENCE}:news`;
export const newsEditorToken = (claims: JWTPayload = {}) =>
  token({ resource_access: { [AUDIENCE]: { roles: ["news"] } }, ...claims });

export type Limiter = RateLimit & { calls: { key: string }[]; allow: boolean };

export function limiter(): Limiter {
  const self: Limiter = {
    calls: [],
    allow: true,
    limit: async (options) => {
      self.calls.push(options);
      return { success: self.allow };
    },
  };
  return self;
}

export function memoryCache(): ContentCache & { store: Map<string, unknown> } {
  const store = new Map<string, unknown>();
  return {
    store,
    get: async <T>(name: string) => store.get(name) as T | undefined,
    put: async (name, _origin, value) => {
      store.set(name, structuredClone(value));
    },
    delete: async (name) => {
      store.delete(name);
    },
  };
}

export type Harness = {
  env: Env;
  deps: Deps;
  cache: ReturnType<typeof memoryCache>;
  limiters: Record<string, Limiter>;
  call: (path: string, init?: RequestInit & { cf?: { country?: string } }) => Promise<Response>;
};

export function harness(overrides: Partial<Env> = {}): Harness {
  const limiters = {
    PORTAL_RL_SERVICES_TW: limiter(),
    PORTAL_RL_SERVICES_OTHER: limiter(),
    PORTAL_RL_NEWS_TW: limiter(),
    PORTAL_RL_NEWS_OTHER: limiter(),
    PORTAL_RL_WRITE: limiter(),
    PORTAL_RL_BAD_TOKEN: limiter(),
    PORTAL_RL_SEARCH: limiter(),
  };
  const testEnv: Env = {
    DB: env.DB,
    ...limiters,
    OIDC_ISSUER: ISSUER,
    OIDC_AUDIENCE: AUDIENCE,
    ADMIN_ROLES: ADMIN_ROLE,
    NEWS_ROLES: NEWS_ROLE,
    APP_VERSION: "1.2.3",
    APP_COMMIT: "abc1234",
    LOG_LEVEL: "error",
    ...overrides,
  };
  const cache = memoryCache();
  const deps: Deps = { keysFor: () => createLocalJWKSet(JWKS), cache };
  const call: Harness["call"] = async (path, init = {}) => {
    const { cf, ...rest } = init;
    const request = new Request(`${ORIGIN}${path}`, rest);
    if (cf) Object.defineProperty(request, "cf", { value: cf });
    const pending: Promise<unknown>[] = [];
    const response = await handle(request, testEnv, (promise) => pending.push(promise), deps);
    await Promise.all(pending);
    return response;
  };
  return { env: testEnv, deps, cache, limiters, call };
}

export const jsonInit = (method: string, body: unknown, headers: Record<string, string> = {}): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json", ...headers },
  body: JSON.stringify(body),
});

export const bearer = (value: string) => ({ Authorization: `Bearer ${value}` });

export async function resetDatabase(): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM services"),
    env.DB.prepare("DELETE FROM categories"),
    env.DB.prepare("DELETE FROM news"),
    env.DB.prepare("DELETE FROM audit_log"),
    env.DB.prepare("UPDATE services_version SET version = 1, write_id = NULL"),
  ]);
}

export const silenceLogs = () => vi.spyOn(console, "log").mockImplementation(() => {});
