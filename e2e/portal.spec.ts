import { expect, test } from "@playwright/test";

import { failOnCspViolations } from "./csp";
import { fakeKeycloak } from "./keycloak";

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

test("waits for the input method before searching", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("searchbox").click();
  const cdp = await page.context().newCDPSession(page);
  for (const text of ["ㄈ", "ㄈㄥ"]) {
    await cdp.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
    await expect(page.getByRole("searchbox")).toHaveValue(text);
    await expect(page.getByRole("link", { name: "Open Wiki" })).toBeVisible();
  }
  await cdp.send("Input.insertText", { text: "封" });
  await expect(page.getByRole("searchbox")).toHaveValue("封");
  await expect(page.getByRole("link", { name: "Open Archive" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open Wiki" })).toBeHidden();
});

test("the search shortcut leaves an open menu or drawer alone", async ({ page }) => {
  await fakeKeycloak(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in" }).click();
  const box = page.getByRole("searchbox");
  await expect(box).toBeVisible();

  await page.getByRole("button", { name: /Ada Lovelace/ }).click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeFocused();
  await page.keyboard.press("Control+k");
  await expect(menu).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await page.keyboard.press("Control+k");
  await expect(box).toBeFocused();

  await page.setViewportSize({ width: 390, height: 700 });
  await page.getByRole("button", { name: "Open menu" }).click();
  const drawer = page.getByRole("dialog");
  const close = drawer.getByRole("button", { name: "Close" });
  await expect(drawer).toBeVisible();
  await close.focus();
  await page.keyboard.press("/");
  await expect(close).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await page.keyboard.press("/");
  await expect(box).toBeFocused();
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
