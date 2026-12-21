import { expect, test } from "@playwright/test";

import { failOnCspViolations } from "./csp";
import { fakeKeycloak } from "./keycloak";

failOnCspViolations();

test("signs in with PKCE, returns to the page and signs out", async ({ page, baseURL }) => {
  const keycloak = await fakeKeycloak(page);

  await page.goto("/?from=e2e");
  // No SSO session: the attempt without a prompt comes back signed out.
  await expect(page).toHaveURL(`${baseURL}/?from=e2e`);
  await page.getByRole("button", { name: "Sign in" }).click();

  // Back on the page sign-in started from, signed in.
  await expect(page).toHaveURL(`${baseURL}/?from=e2e`);
  const account = page.getByRole("button", { name: /Ada Lovelace/ });
  await expect(account).toBeVisible();

  expect(keycloak.authorize[0].searchParams.get("prompt")).toBe("none");
  const authorize = keycloak.authorize[1];
  expect(authorize.searchParams.get("prompt")).toBeNull();
  expect(authorize.searchParams.get("client_id")).toBe("portal-web");
  expect(authorize.searchParams.get("redirect_uri")).toBe(`${baseURL}/auth/callback`);
  expect(authorize.searchParams.get("scope")).toBe("openid profile email");
  expect(authorize.searchParams.get("code_challenge_method")).toBe("S256");

  await account.click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();

  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  // Signed out on purpose: this tab doesn't sign in on its own again.
  expect(keycloak.authorize).toHaveLength(2);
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

test("with an SSO session at Keycloak, signs in without a click, once per tab", async ({
  page,
  baseURL,
}) => {
  const keycloak = await fakeKeycloak(page, { ssoSession: true });

  await page.goto("/?from=e2e#top");

  await expect(page.getByRole("button", { name: /Ada Lovelace/ })).toBeVisible();
  await expect(page).toHaveURL(`${baseURL}/?from=e2e#top`);
  expect(keycloak.authorize).toHaveLength(1);
  expect(keycloak.authorize[0].searchParams.get("prompt")).toBe("none");

  // The tokens stay in this tab's sessionStorage: a reload doesn't go back to Keycloak.
  await page.reload();
  await expect(page.getByRole("button", { name: /Ada Lovelace/ })).toBeVisible();
  expect(keycloak.authorize).toHaveLength(1);
});
