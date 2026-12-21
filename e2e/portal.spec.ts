import { expect, test } from "@playwright/test";

import { failOnCspViolations } from "./csp";

failOnCspViolations();

test("lists the configured services", async ({ page }) => {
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

test("shows the configuration error page without config.json", async ({ page }) => {
  await page.route("**/config.json", (route) => route.fulfill({ status: 404, body: "" }));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Couldn't load the configuration" })).toBeVisible();
  await expect(page).toHaveTitle("Portal");
});
