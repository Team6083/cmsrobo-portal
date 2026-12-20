import { expect, test, type Page } from "@playwright/test";

import { failOnCspViolations } from "./csp";

failOnCspViolations();

const AUTHORITY = "https://auth.example.test/realms/test";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" };

function jwt(claims: Record<string, unknown>) {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "RS256", typ: "JWT" })}.${part(claims)}.signature`;
}

/** A stand-in for Keycloak: discovery, authorize, token and logout. */
async function fakeKeycloak(page: Page) {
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
    back.searchParams.set("code", "test-code");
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

test("signs in with PKCE, returns to the page and signs out", async ({ page, baseURL }) => {
  const keycloak = await fakeKeycloak(page);

  await page.goto("/?from=e2e");
  await page.getByRole("button", { name: "Sign in" }).click();

  // Back on the page sign-in started from, signed in.
  await expect(page).toHaveURL(`${baseURL}/?from=e2e`);
  const account = page.getByRole("button", { name: /Ada Lovelace/ });
  await expect(account).toBeVisible();

  const authorize = keycloak.authorize[0];
  expect(authorize.searchParams.get("client_id")).toBe("portal-web");
  expect(authorize.searchParams.get("redirect_uri")).toBe(`${baseURL}/auth/callback`);
  expect(authorize.searchParams.get("scope")).toBe("openid profile email");
  expect(authorize.searchParams.get("code_challenge_method")).toBe("S256");

  await account.click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();

  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  const logout = keycloak.logout[0];
  expect(logout.searchParams.get("post_logout_redirect_uri")).toBe(`${baseURL}/`);
  expect(logout.searchParams.get("id_token_hint")).toBeTruthy();
});

test("a callback without a sign-in in progress goes home", async ({ page }) => {
  await fakeKeycloak(page);
  await page.goto("/auth/callback");
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Team services" })).toBeVisible();
});
