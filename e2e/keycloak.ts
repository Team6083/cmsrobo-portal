import type { Page } from "@playwright/test";

export const AUTHORITY = "https://auth.example.test/realms/test";
export const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" };

function jwt(claims: Record<string, unknown>) {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "RS256", typ: "JWT" })}.${part(claims)}.signature`;
}

/**
 * A stand-in for Keycloak: discovery, authorize, token and logout. With no SSO
 * session (the default) it answers prompt=none with login_required.
 */
export async function fakeKeycloak(page: Page, { ssoSession = false } = {}) {
  const requests = { authorize: [] as URL[], logout: [] as URL[] };

  await page.route(`${AUTHORITY}/.well-known/openid-configuration`, (route) =>
    route.fulfill({
      headers: CORS,
      json: {
        issuer: AUTHORITY,
        authorization_endpoint: `${AUTHORITY}/protocol/openid-connect/auth`,
        token_endpoint: `${AUTHORITY}/protocol/openid-connect/token`,
        end_session_endpoint: `${AUTHORITY}/protocol/openid-connect/logout`,
        userinfo_endpoint: `${AUTHORITY}/protocol/openid-connect/userinfo`,
        jwks_uri: `${AUTHORITY}/protocol/openid-connect/certs`,
      },
    }),
  );

  await page.route(`${AUTHORITY}/protocol/openid-connect/auth?*`, (route) => {
    const url = new URL(route.request().url());
    requests.authorize.push(url);
    const back = new URL(url.searchParams.get("redirect_uri")!);
    if (url.searchParams.get("prompt") === "none" && !ssoSession) {
      back.searchParams.set("error", "login_required");
    } else {
      back.searchParams.set("code", "test-code");
    }
    back.searchParams.set("state", url.searchParams.get("state")!);
    return route.fulfill({ status: 302, headers: { Location: back.href } });
  });

  await page.route(`${AUTHORITY}/protocol/openid-connect/token`, (route) => {
    const now = Math.floor(Date.now() / 1000);
    const claims = {
      iss: AUTHORITY,
      aud: "portal-web",
      sub: "user-1",
      iat: now,
      exp: now + 300,
      name: "Ada Lovelace",
      preferred_username: "ada",
      email: "ada@example.test",
    };
    return route.fulfill({
      headers: CORS,
      json: {
        access_token: jwt({ ...claims, typ: "Bearer" }),
        id_token: jwt({ ...claims, typ: "ID" }),
        refresh_token: "test-refresh",
        token_type: "Bearer",
        expires_in: 300,
        scope: "openid profile email",
      },
    });
  });

  await page.route(`${AUTHORITY}/protocol/openid-connect/logout?*`, (route) => {
    const url = new URL(route.request().url());
    requests.logout.push(url);
    return route.fulfill({
      status: 302,
      headers: { Location: url.searchParams.get("post_logout_redirect_uri")! },
    });
  });

  return requests;
}
