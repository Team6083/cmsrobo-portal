import { expect, test } from "@playwright/test";

import { failOnCspViolations } from "./csp";

failOnCspViolations();

test("lists the services from the content API", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Team services" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Wiki" })).toHaveAttribute(
    "href",
    "https://wiki.example.test/",
  );
  await expect(page.getByText("Guides and rules.")).toBeVisible();
  await expect(page.getByText("Beta")).toBeVisible();
  await expect(page).toHaveTitle("Portal · Example Robotics");
});

test("finds a service from the keyboard", async ({ page }) => {
  await page.goto("/");
  const box = page.getByRole("searchbox", { name: "Search services" });
  await expect(box).toBeVisible();
  await page.keyboard.press("/");
  await expect(box).toBeFocused();
  await page.keyboard.type("arch");
  await expect(page.getByRole("link", { name: "Open Archive" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Wiki" })).toBeHidden();

  await page.context().route("https://archive.example.test/", (route) =>
    route.fulfill({ contentType: "text/html", body: "Archive" }),
  );
  const popup = page.waitForEvent("popup");
  await page.keyboard.press("Enter");
  await expect(await popup).toHaveURL("https://archive.example.test/");
});

test.describe("in Traditional Chinese", () => {
  test.use({ locale: "zh-TW" });

  test("follows the browser's language", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "團隊服務" })).toBeVisible();
    await expect(page.getByText("網頁封存")).toBeVisible();
    await expect(page).toHaveTitle("Portal · Example Robotics");
  });
});

test("shows the not-found page for an unknown path", async ({ page }) => {
  await page.goto("/no-such-page");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.getByRole("link", { name: "Back to home" }).click();
  await expect(page.getByRole("heading", { name: "Team services" })).toBeVisible();
});

test("keeps the page working when the content API fails", async ({ page }) => {
  await page.route("**/api/v1/services?*", (route) =>
    route.fulfill({ status: 500, json: { error: { code: "internal_error", message: "x" } } }),
  );
  await page.goto("/");
  await expect(page.getByText("Couldn't load the services.")).toBeVisible();
  await page.unroute("**/api/v1/services?*");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("link", { name: "Open Wiki" })).toBeVisible();
});

test("shows the configuration error page without config.json", async ({ page }) => {
  await page.route("**/config.json", (route) => route.fulfill({ status: 404, body: "" }));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Couldn't load the configuration" })).toBeVisible();
  await expect(page).toHaveTitle("Portal");
});
