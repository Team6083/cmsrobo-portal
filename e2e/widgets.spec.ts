import { expect, test } from "@playwright/test";

import { failOnCspViolations } from "./csp";
import { CORS, fakeKeycloak } from "./keycloak";

failOnCspViolations();

const TASKS = "https://procure-api.example.test/api/v1/me/tasks";

test("a signed-in user sees what waits in procurement-hub", async ({ page }) => {
  await fakeKeycloak(page);
  const authorization: (string | undefined)[] = [];
  await page.route(TASKS, (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ headers: CORS });
    authorization.push(route.request().headers().authorization);
    return route.fulfill({
      headers: CORS,
      json: {
        proposalDrafts: [],
        proposalsToHandle: [],
        itemsToReview: [{ batch: {}, count: 2 }],
        returnedItems: [],
        reviewsToConfirm: [],
        itemsToPurchase: [{ vendorId: null, vendor: null, inactive: false, count: 3, myBatches: 0 }],
      },
    });
  });

  await page.goto("/");
  // Not signed in: no widget, no call.
  await expect(page.getByRole("heading", { name: "Team services" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Procurement" })).toHaveCount(0);

  await page.getByRole("button", { name: "Sign in" }).click();

  const widget = page.getByRole("region", { name: "Procurement" });
  await expect(widget.getByRole("link", { name: "Items to purchase" })).toHaveAttribute(
    "href",
    "https://procure.example.test/purchasing",
  );
  await expect(widget.getByText("3", { exact: true })).toBeVisible();
  expect(authorization[0]).toMatch(/^Bearer /);
});

test("a widget whose API fails leaves the rest of the page working", async ({ page }) => {
  await fakeKeycloak(page);
  await page.route(TASKS, (route) =>
    route.fulfill({
      status: 503,
      headers: CORS,
      json: { error: { code: "upstream_unavailable", message: "down" } },
    }),
  );

  await page.goto("/");
  await page.getByRole("button", { name: "Sign in" }).click();

  const widget = page.getByRole("region", { name: "Procurement" });
  await expect(widget.getByText("Couldn't load this right now.")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("link", { name: "Open Wiki" })).toBeVisible();
});

test("with nothing waiting, the widgets and their heading don't show", async ({ page }) => {
  await fakeKeycloak(page);
  let called = false;
  await page.route(TASKS, (route) => {
    called = true;
    return route.fulfill({
      headers: CORS,
      json: { proposalDrafts: [], proposalsToHandle: [], itemsToReview: [], returnedItems: [], reviewsToConfirm: [] },
    });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: /Ada Lovelace/ })).toBeVisible();
  await expect.poll(() => called).toBe(true);
  await expect(page.getByRole("heading", { name: "Waiting for you" })).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Procurement" })).toHaveCount(0);
});
