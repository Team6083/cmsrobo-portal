import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { remoteKeySource, UpstreamUnavailable } from "./auth";
import { ISSUER, JWKS, token } from "./test/helpers";
import { decodeProtectedHeader } from "jose";

const DISCOVERY = `${ISSUER}/.well-known/openid-configuration`;
const JWKS_URI = `${ISSUER}/protocol/openid-connect/certs`;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function idp(keys: unknown = JWKS) {
  const calls: string[] = [];
  let down = false;
  const fetcher = async (url: string) => {
    calls.push(url);
    if (down) throw new TypeError("network down");
    if (url === DISCOVERY) return json({ issuer: ISSUER, jwks_uri: JWKS_URI });
    if (url === JWKS_URI) return json(keys);
    return json({}, 404);
  };
  return { fetcher, calls, setDown: (value: boolean) => (down = value) };
}

async function lookUp(getKey: ReturnType<typeof remoteKeySource>, kid = "test-key") {
  const jwt = await token({}, { kid });
  return getKey(decodeProtectedHeader(jwt) as never, { payload: "", signature: "" } as never);
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-21T00:00:00Z"), toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
});

describe("remoteKeySource", () => {
  it("fetches discovery and keys on first use, not before", async () => {
    const server = idp();
    const getKey = remoteKeySource(ISSUER, server.fetcher);
    expect(server.calls).toEqual([]);
    await expect(lookUp(getKey)).resolves.toBeTruthy();
    expect(server.calls).toEqual([DISCOVERY, JWKS_URI]);
    await lookUp(getKey);
    expect(server.calls).toHaveLength(2);
  });

  it("uses only signing keys", async () => {
    const server = idp({ keys: JWKS.keys.map((key) => ({ ...key, use: "enc" })) });
    await expect(lookUp(remoteKeySource(ISSUER, server.fetcher))).rejects.toBeInstanceOf(UpstreamUnavailable);
  });

  it("looks again for an unknown kid, but not more than once a minute", async () => {
    const server = idp();
    const getKey = remoteKeySource(ISSUER, server.fetcher);
    await lookUp(getKey);
    vi.setSystemTime(new Date("2026-12-21T00:00:30Z"));
    await expect(lookUp(getKey, "rotated")).rejects.toThrow();
    expect(server.calls).toHaveLength(2);
    vi.setSystemTime(new Date("2026-12-21T00:01:30Z"));
    await expect(lookUp(getKey, "rotated")).rejects.toThrow();
    expect(server.calls).toHaveLength(4);
  });

  it("keeps the keys it has when the identity provider is down", async () => {
    const server = idp();
    const getKey = remoteKeySource(ISSUER, server.fetcher);
    await lookUp(getKey);
    server.setDown(true);
    vi.setSystemTime(new Date("2026-12-21T00:20:00Z"));
    await expect(lookUp(getKey)).resolves.toBeTruthy();
  });

  it("reports the identity provider unavailable when it has no keys at all", async () => {
    const server = idp();
    server.setDown(true);
    const getKey = remoteKeySource(ISSUER, server.fetcher);
    await expect(lookUp(getKey)).rejects.toBeInstanceOf(UpstreamUnavailable);
    // And doesn't ask again for a minute.
    await expect(lookUp(getKey)).rejects.toBeInstanceOf(UpstreamUnavailable);
    expect(server.calls).toHaveLength(1);
  });

  it("refuses a discovery document for another issuer", async () => {
    const fetcher = async () => json({ issuer: "https://evil.example.test", jwks_uri: JWKS_URI });
    await expect(lookUp(remoteKeySource(ISSUER, fetcher))).rejects.toBeInstanceOf(UpstreamUnavailable);
  });
});
