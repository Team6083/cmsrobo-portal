import { expect, test, type Page } from "@playwright/test";

import { failOnCspViolations } from "./csp";
import { CORS, fakeKeycloak } from "./keycloak";

failOnCspViolations();

const box = (page: Page) => page.getByRole("combobox", { name: "Search the portal" });

test("opens over any page and launches a service from the keyboard", async ({ page }) => {
  await page.goto("/no-such-page");
  await page.getByRole("link", { name: "Back to home" }).click();
  await expect(page.getByRole("heading", { name: "Team services" })).toBeVisible();
  await page.keyboard.press("/");
  await expect(box(page)).toBeFocused();
  await expect(box(page)).toHaveValue("");
  await expect(page.getByRole("option", { name: "Wiki" })).toBeVisible();

  await page.keyboard.type("arch");
  await expect(page.getByRole("option", { name: /Archive/ })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("option", { name: /Wiki/ })).toBeHidden();

  await page.context().route("https://archive.example.test/", (route) =>
    route.fulfill({ contentType: "text/html", body: "Archive" }),
  );
  const popup = page.waitForEvent("popup");
  await page.keyboard.press("Enter");
  await expect(await popup).toHaveURL("https://archive.example.test/");
  await expect(box(page)).toBeHidden();
});

test("opens a service with the signed-in person's username in its address", async ({ page }) => {
  await fakeKeycloak(page);
  await page.route("**/api/v1/services?*", (route) =>
    route.fulfill({
      json: {
        categories: [],
        services: [{ url: "https://ai.example.test/login?email={username}@example.test", name: "AI", beta: false }],
      },
    }),
  );
  await page.goto("/");
  await expect(page.getByRole("link", { name: "Open AI" })).toHaveAttribute("href", "https://ai.example.test/login");
  await page.getByRole("button", { name: "Sign in" }).click();
  const href = "https://ai.example.test/login?email=ada@example.test";
  await expect(page.getByRole("link", { name: "Open AI" })).toHaveAttribute("href", href);

  await page.context().route("https://ai.example.test/**", (route) =>
    route.fulfill({ contentType: "text/html", body: "AI" }),
  );
  await page.keyboard.press("/");
  await page.keyboard.type("ai");
  await expect(page.getByRole("option", { name: "AI" })).toHaveAttribute("aria-selected", "true");
  const popup = page.waitForEvent("popup");
  await page.keyboard.press("Enter");
  await expect(await popup).toHaveURL(href);
});

test("moves over the grid with the arrows; Escape and a click beside it close", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("banner").getByRole("button", { name: "Search the portal" }).click();
  const options = page.getByRole("option");
  await expect(options.first()).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(options.nth(0)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowRight");
  await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Escape");
  await expect(box(page)).toBeHidden();

  await page.keyboard.press("Control+k");
  await expect(box(page)).toBeFocused();
  await page.mouse.click(10, 600);
  await expect(box(page)).toBeHidden();
});

test("scrolls to what the arrows reach, on a phone too", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await page.route("**/api/v1/services?*", (route) =>
    route.fulfill({
      json: {
        categories: [],
        services: Array.from({ length: 40 }, (_, i) => ({
          url: `https://s${i}.example.test/`,
          name: `Tool ${i}`,
          beta: false,
        })),
      },
    }),
  );
  await page.goto("/");
  await page.getByRole("banner").getByRole("button", { name: "Search the portal" }).click();
  await expect(box(page)).toBeFocused();
  await page.keyboard.type("tool");
  const last = page.getByRole("option", { name: "Tool 39" });
  // An option that isn't there yet is not in the viewport either, and the
  // arrows do nothing until the services have loaded.
  await expect(last).toBeAttached();
  await expect(last).not.toBeInViewport();
  for (let i = 0; i < 39; i++) await page.keyboard.press("ArrowDown");
  await expect(last).toHaveAttribute("aria-selected", "true");
  await expect(last).toBeInViewport({ ratio: 1 });
  await expect(box(page)).toBeInViewport({ ratio: 1 });
});

test("waits for the input method before searching", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Team services" })).toBeVisible();
  await page.keyboard.press("/");
  await expect(box(page)).toBeFocused();
  const cdp = await page.context().newCDPSession(page);
  for (const text of ["ㄈ", "ㄈㄥ"]) {
    await cdp.send("Input.imeSetComposition", { text, selectionStart: text.length, selectionEnd: text.length });
    await expect(box(page)).toHaveValue(text);
    await expect(page.getByRole("option", { name: /Wiki/ })).toBeVisible();
  }
  await cdp.send("Input.insertText", { text: "封" });
  await expect(box(page)).toHaveValue("封");
  await expect(page.getByRole("option", { name: /Archive/ })).toBeVisible();
  await expect(page.getByRole("option", { name: /Wiki/ })).toBeHidden();
});

test("the shortcut leaves an open menu alone", async ({ page }) => {
  await fakeKeycloak(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: /Ada Lovelace/ }).click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeFocused();
  await page.keyboard.press("Control+k");
  await expect(menu).toBeFocused();
  await expect(box(page)).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await page.keyboard.press("Control+k");
  await expect(box(page)).toBeFocused();
});

test("a signed-in user also finds what other systems hold", async ({ page }) => {
  const keycloak = await fakeKeycloak(page);
  const asked: string[] = [];
  const answer = (glob: string, json: unknown, status = 200) =>
    page.route(glob, (route) => {
      if (route.request().method() === "OPTIONS") return route.fulfill({ headers: CORS });
      asked.push(route.request().url());
      expect(route.request().headers().authorization).toMatch(/^Bearer /);
      return route.fulfill({ status, headers: CORS, json });
    });
  await answer("https://partbook-api.example.test/api/v1/parts?*", {
    items: [{ id: "p1", name: "Falcon motor", description: "Brushless" }],
    nextCursor: "next",
  });
  await answer("https://partbook-api.example.test/api/v1/companies?*", { items: [], nextCursor: null });
  await answer("https://procure-api.example.test/api/v1/batches?*", { error: { code: "missing_role", message: "" } }, 403);
  await answer("https://procure-api.example.test/api/v1/vendor-orders?*", { error: { code: "internal_error", message: "" } }, 500);
  await answer("https://scrollback-api.example.test/api/v1/search?*", {
    messages: [{ channel: "C1", ts: "1700000000.000100", threadTs: "1690000000.000200", text: "the <https://x.test|motor> &amp; more" }],
  });
  await answer("**/api/v1/search/wiki?*", {
    items: [{ id: "w1", locale: "en", path: "guides/motors", title: "Choosing a motor", description: "" }],
    total: 1,
  });

  await page.goto("/");
  // Back from the sign-in without a click, which found no session.
  await expect.poll(() => keycloak.authorize.length).toBe(1);
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await page.keyboard.press("/");
  await expect(box(page)).toBeFocused();
  await page.keyboard.type("motor");
  await expect(page.getByText("Sign in to search the team's other systems too.")).toBeVisible();
  expect(asked).toEqual([]);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("button", { name: /Ada Lovelace/ })).toBeVisible();
  await page.keyboard.press("/");
  await page.keyboard.type("motor", { delay: 30 });

  const parts = page.getByRole("group", { name: "Parts" });
  await expect(parts.getByRole("option", { name: /Falcon motor/ })).toHaveAttribute(
    "href",
    "https://procure.example.test/parts/p1",
  );
  await expect(parts.getByRole("link", { name: "See all results" })).toHaveAttribute(
    "href",
    "https://procure.example.test/parts?q=motor",
  );
  await expect(
    page.getByRole("group", { name: "Slack messages · Alpha" }).getByRole("option", { name: /the motor & more/ }),
  ).toHaveAttribute("href", "https://scrollback.example.test/w/alpha/c/C1/t/1690000000.000200?ts=1700000000.000100");
  await expect(
    page.getByRole("group", { name: "Wiki pages" }).getByRole("option", { name: /Choosing a motor/ }),
  ).toHaveAttribute("href", "https://wiki.example.test/en/guides/motors");
  // No access: left out. Failed: says so, and the rest still shows.
  await expect(page.getByRole("group", { name: "Vendor orders" })).toContainText("Couldn't load this right now.");
  await expect(page.getByRole("group", { name: "Purchasing batches" })).toHaveCount(0);
  // Once per kind, not once per letter.
  expect(asked).toHaveLength(6);
});

test("the home page's search box does not cut the newest notice short", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const text = "The workshop is closed on Friday for the safety inspection, so pick up your parts by Thursday evening";
  await page.route("**/api/v1/news", (route) =>
    route.fulfill({
      json: { items: [{ id: 1, text, date: "2026-12-01", url: "https://news.example.test/" }] },
    }),
  );
  await page.goto("/");
  const notice = page.getByRole("link", { name: text });
  await expect(notice).toBeVisible();
  const height = async () => (await notice.boundingBox())!.height;
  const cut = () => notice.evaluate((el) => el.scrollWidth > el.clientWidth);
  // The whole row is its own, so it fits on one line.
  const line = await height();
  expect(line).toBeLessThan(32);
  expect(await cut()).toBe(false);

  // On a phone it goes on to more lines.
  await page.setViewportSize({ width: 390, height: 800 });
  await expect.poll(height).toBeGreaterThan(line * 1.5);
  expect(await cut()).toBe(false);
});
