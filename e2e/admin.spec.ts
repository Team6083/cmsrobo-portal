import { expect, test, type Page } from "@playwright/test";

import { failOnCspViolations } from "./csp";
import { fakeKeycloak } from "./keycloak";

failOnCspViolations();

const ME = { sub: "user-1", name: "Ada Lovelace", email: null, roles: [], allowed: true };

/** The admin endpoints, with services kept in memory and versioned like the Worker does. */
async function fakeAdminApi(page: Page, { isAdmin = true } = {}) {
  const state = {
    version: 4,
    doc: {
      categories: [{ id: "docs", name: "Docs", visibility: "public" }],
      services: [{ url: "https://wiki.example.test/", name: "Wiki", beta: false, category: "docs", visibility: "public" }],
    },
    saved: [] as { ifMatch: string | undefined; body: unknown }[],
  };
  await page.route("**/api/v1/me", (route) => route.fulfill({ json: { ...ME, isAdmin } }));
  await page.route("**/api/v1/admin/services", async (route) => {
    const request = route.request();
    if (request.method() === "PUT") {
      const ifMatch = request.headers()["if-match"];
      state.saved.push({ ifMatch, body: request.postDataJSON() });
      if (ifMatch !== `"${state.version}"`) {
        return route.fulfill({
          status: 412,
          headers: { ETag: `"${state.version}"` },
          json: { error: { code: "version_conflict", message: "stale" } },
        });
      }
      state.version += 1;
      state.doc = request.postDataJSON();
    }
    return route.fulfill({ headers: { ETag: `"${state.version}"` }, json: { version: state.version, ...state.doc } });
  });
  await page.route("**/api/v1/admin/news?*", (route) => route.fulfill({ json: { items: [], nextCursor: null } }));
  return state;
}

test("an admin adds a service restricted to a group", async ({ page }) => {
  await fakeKeycloak(page);
  const api = await fakeAdminApi(page);

  await page.goto("/");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("link", { name: "Manage" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Manage the home page" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: /Address/ }).first()).toHaveValue("https://wiki.example.test/");

  await page.getByRole("button", { name: "Add service" }).click();
  // The new service is the second; "Who can see it" also shows on the category, first.
  await page.getByRole("textbox", { name: "Address" }).nth(1).fill("https://mech.example.test/");
  await page.getByRole("textbox", { name: "Name · English" }).nth(1).fill("Mechanical");
  await page.getByRole("combobox", { name: "Who can see it" }).nth(2).selectOption("restricted");

  // Restricted with nobody named: the form says so before anything is sent.
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Fix the fields marked above.")).toBeVisible();
  expect(api.saved).toHaveLength(0);

  await page.getByRole("textbox", { name: "Groups" }).fill("/members/mechanical");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true }).first()).toBeVisible();

  expect(api.saved).toEqual([
    {
      ifMatch: '"4"',
      body: {
        categories: [{ id: "docs", name: "Docs", visibility: "public" }],
        services: [
          { url: "https://wiki.example.test/", name: "Wiki", beta: false, category: "docs", visibility: "public" },
          {
            url: "https://mech.example.test/",
            name: "Mechanical",
            beta: false,
            visibility: "restricted",
            audience: { groups: ["/members/mechanical"] },
          },
        ],
      },
    },
  ]);
});

test("a save that lost to someone else's reloads the latest version", async ({ page }) => {
  await fakeKeycloak(page);
  const api = await fakeAdminApi(page);

  await page.goto("/");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("link", { name: "Manage" }).click();
  await expect(page.getByRole("textbox", { name: /Address/ }).first()).toHaveValue("https://wiki.example.test/");

  // Someone else saves first.
  api.version = 5;
  api.doc.services[0].url = "https://wiki2.example.test/";

  await page.getByRole("textbox", { name: "Name · English" }).fill("Team wiki");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Someone else changed this first")).toBeVisible();
  await expect(page.getByRole("textbox", { name: /Address/ }).first()).toHaveValue("https://wiki2.example.test/");
});

test("someone who isn't an admin gets no link and no editor", async ({ page }) => {
  await fakeKeycloak(page);
  await fakeAdminApi(page, { isAdmin: false });

  await page.goto("/");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("link", { name: "Open Wiki" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Manage" })).toHaveCount(0);

  await page.goto("/admin");
  await expect(page.getByText("Only admins can manage the home page.", { exact: false })).toBeVisible({
    timeout: 15_000,
  });
});
