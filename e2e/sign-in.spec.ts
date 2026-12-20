import { expect, test } from "@playwright/test";

import { failOnCspViolations } from "./csp";
import { fakeKeycloak } from "./keycloak";

failOnCspViolations();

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
