import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { failOnCspViolations } from "./csp";
import { fakeKeycloak } from "./keycloak";

failOnCspViolations();

const ME = { sub: "user-1", name: "Ada Lovelace", email: null, roles: [], allowed: true };

/** The admin endpoints, with services kept in memory and versioned like the Worker does. */
async function fakeAdminApi(page: Page, { isAdmin = true, canEditNews }: { isAdmin?: boolean; canEditNews?: boolean } = {}) {
  const state = {
    version: 4,
    doc: {
      categories: [{ id: "docs", name: "Docs", visibility: "public" }],
      services: [{ url: "https://wiki.example.test/", name: "Wiki", beta: false, category: "docs", visibility: "public" }],
    },
    saved: [] as { ifMatch: string | undefined; body: unknown }[],
  };
  await page.route("**/api/v1/me", (route) => route.fulfill({ json: { ...ME, isAdmin, canEditNews: canEditNews ?? isAdmin } }));
  await page.route(/\/api\/v1\/admin\/services(\?icons=lucide)?$/, async (route) => {
    const request = route.request();
    if (request.method() === "PUT") {
      // The API refuses a save without it.
      expect(new URL(request.url()).search).toBe("?icons=lucide");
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
    // Weak, as Cloudflare makes a strong ETag when it compresses: the page
    // must take the version from the body.
    return route.fulfill({ headers: { ETag: `W/"${state.version}"` }, json: { version: state.version, ...state.doc } });
  });
  await page.route("**/api/v1/admin/news?*", (route) => route.fulfill({ json: { items: [], nextCursor: null } }));
  return state;
}

async function openManage(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("link", { name: "Manage" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Manage the home page" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit Wiki" })).toBeVisible();
}

test("an admin adds a service restricted to a group", async ({ page }) => {
  await fakeKeycloak(page);
  const api = await fakeAdminApi(page);
  await openManage(page);

  await page.getByRole("button", { name: "Add service", exact: true }).click();
  const panel = page.getByRole("dialog");
  await panel.getByRole("textbox", { name: "Address" }).fill("https://mech.example.test/");
  await panel.getByRole("textbox", { name: "Name · English" }).fill("Mechanical");
  await panel.getByRole("combobox", { name: "Who can see it" }).selectOption("restricted");
  await panel.getByRole("button", { name: "Done" }).click();

  // Restricted with nobody named: the form says so before anything is sent.
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Some items need fixing")).toBeVisible();
  await expect(page.getByText("Needs fixing")).toBeVisible();
  expect(api.saved).toHaveLength(0);

  await page.getByRole("button", { name: "Edit Mechanical" }).click();
  await panel.getByRole("textbox", { name: "Groups" }).fill("/members/mechanical");
  await panel.getByRole("button", { name: "Done" }).click();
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

test("an admin picks a service's icon by searching Lucide", async ({ page }) => {
  // From the start: it is among the first suggestions, so it may load before it is searched for.
  const svg = page.waitForResponse((response) => /\/assets\/lucide-[\d.]+\/bot\.svg$/.test(response.url()));
  await fakeKeycloak(page);
  const api = await fakeAdminApi(page);
  await openManage(page);
  const row = page.getByRole("button", { name: "Drag Wiki to reorder" }).locator("xpath=..");
  await expect(row.locator("[data-icon=link]")).toBeVisible();

  await page.getByRole("button", { name: "Edit Wiki" }).click();
  const panel = page.getByRole("dialog");
  const icon = panel.getByRole("combobox", { name: "Icon" });

  // A name that doesn't exist is caught before anything is sent.
  await icon.fill("no-such-icon");
  await panel.getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Needs fixing")).toBeVisible();
  expect(api.saved).toHaveLength(0);
  await page.getByRole("button", { name: "Edit Wiki" }).click();
  await expect(panel.getByText("Lucide has no icon with this name.")).toBeVisible();

  // Key by key: book is an icon too, and typing on must not lose it.
  await icon.fill("");
  await icon.pressSequentially("book-open");
  await expect(icon).toHaveValue("book-open");
  await icon.press("Backspace");
  await expect(icon).toHaveValue("book-ope");

  // Found by a tag, not its name.
  await icon.fill("robot");
  await panel.getByRole("option", { name: "bot", exact: true }).click();
  await expect(icon).toHaveValue("bot");
  expect((await svg).headers()["content-type"]).toBe("image/svg+xml");
  await panel.getByRole("button", { name: "Done" }).click();
  await expect(row.locator("[data-icon=bot]")).toBeVisible();
  // Its background is the icon: high contrast must not paint it like the page's.
  await page.emulateMedia({ forcedColors: "active" });
  const [ink, paper] = await row.locator("[data-icon=bot]").evaluate((element) => {
    const probe = document.body.appendChild(document.createElement("div"));
    probe.style.cssText = "forced-color-adjust: none; background: Canvas";
    return [getComputedStyle(element).backgroundColor, getComputedStyle(probe).backgroundColor];
  });
  expect(ink).not.toBe(paper);
  await page.emulateMedia({ forcedColors: "none" });

  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true }).first()).toBeVisible();
  expect(api.saved[0].body).toMatchObject({ services: [{ name: "Wiki", icon: "bot" }] });
});

test("a service shows when its category narrows who may see it", async ({ page }) => {
  await fakeKeycloak(page);
  await fakeAdminApi(page);
  await openManage(page);
  const wiki = page.getByRole("button", { name: "Drag Wiki to reorder" }).locator("xpath=..");
  await expect(wiki.getByText("Everyone (from category)")).toBeVisible();

  // A service in a category follows it unless narrowed.
  await page.getByRole("button", { name: "Edit Wiki" }).click();
  const select = page.getByRole("dialog").getByRole("combobox", { name: "Who can see it" });
  await expect(select.locator("option:checked")).toHaveText("Same as its category");
  await page.getByRole("dialog").getByRole("button", { name: "Done" }).click();

  await page.getByRole("button", { name: "Edit category Docs" }).click();
  const panel = page.getByRole("dialog");
  await expect(panel.getByText("This also limits every service in the category")).toBeVisible();
  await panel.getByRole("combobox", { name: "Who can see it" }).selectOption("signed_in");
  await panel.getByRole("button", { name: "Done" }).click();
  await expect(wiki.getByText("Signed-in members (from category)")).toBeVisible();
});

test("an admin drags a service out of its category", async ({ page }) => {
  await fakeKeycloak(page);
  const api = await fakeAdminApi(page);
  await openManage(page);

  const handle = (await page.getByRole("button", { name: "Drag Wiki to reorder" }).boundingBox())!;
  const other = (await page.getByText("Services with no category are listed here").boundingBox())!;
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2);
  await page.mouse.down();
  await page.mouse.move(handle.x + 10, handle.y + 20, { steps: 5 });
  await page.mouse.move(other.x + other.width / 2, other.y + other.height / 2, { steps: 20 });
  await page.mouse.up();

  await expect(page.getByText("Docs", { exact: true }).locator("xpath=../..").getByText("No services yet")).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true }).first()).toBeVisible();
  expect(api.saved.at(-1)?.body).toEqual({
    categories: [{ id: "docs", name: "Docs", visibility: "public" }],
    services: [{ url: "https://wiki.example.test/", name: "Wiki", beta: false, visibility: "public" }],
  });
});

test("an admin exports the content and imports a file", async ({ page }) => {
  await fakeKeycloak(page);
  const api = await fakeAdminApi(page);
  const created: unknown[] = [];
  await page.route("**/api/v1/admin/news", (route) => {
    created.push(route.request().postDataJSON());
    return route.fulfill({
      status: 201,
      json: { id: created.length, version: 1, createdAt: "x", updatedAt: "x", ...route.request().postDataJSON() },
    });
  });
  await openManage(page);

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export JSON" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^portal-content-\d{4}-\d{2}-\d{2}\.json$/);
  expect(JSON.parse(readFileSync(await file.path(), "utf8"))).toEqual({
    icons: "lucide",
    ...api.doc,
    news: [],
  });

  // An old config.json: its other fields are ignored, every item comes in public.
  await page.getByLabel("Import JSON").setInputFiles({
    name: "config.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({
        orgName: "Example",
        categories: [{ id: "build", name: "Build" }],
        services: [{ url: "https://cad.example.test/", name: "CAD", icon: "book", category: "build" }],
        news: [{ text: "Hello", date: "2026-12-01" }],
      }),
    ),
  });
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Replace the categories (1) and services (1)")).toBeVisible();
  await expect(dialog.getByText("Add 1 news item")).toBeVisible();
  await expect(dialog.getByText("book → book-open")).toBeVisible();
  await dialog.getByRole("button", { name: "Import" }).click();

  // News is added at once; the services wait for Save.
  await expect(page.getByText("Added 1 news item")).toBeVisible();
  expect(created).toEqual([{ text: "Hello", date: "2026-12-01", visibility: "public" }]);
  await expect(page.getByRole("button", { name: "Edit CAD" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit Wiki" })).toHaveCount(0);
  expect(api.saved).toHaveLength(0);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true }).first()).toBeVisible();
  expect(api.saved.at(-1)?.body).toEqual({
    categories: [{ id: "build", name: "Build", visibility: "public" }],
    services: [{ url: "https://cad.example.test/", name: "CAD", icon: "book-open", beta: false, category: "build", visibility: "public" }],
  });
});

test("a file that doesn't pass the checks says where, and imports nothing", async ({ page }) => {
  await fakeKeycloak(page);
  const api = await fakeAdminApi(page);
  await openManage(page);
  await page.getByLabel("Import JSON").setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ services: [{ url: "nope", name: "X" }] })),
  });
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("This file can't be imported")).toBeVisible();
  await expect(dialog.getByText("services[0].url")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Import" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("button", { name: "Edit Wiki" })).toBeVisible();
  expect(api.saved).toHaveLength(0);
});

test("deleting a restricted category keeps its services restricted", async ({ page }) => {
  await fakeKeycloak(page);
  const api = await fakeAdminApi(page);
  api.doc.categories[0] = { id: "docs", name: "Docs", visibility: "restricted", audience: { groups: ["/members"] } } as never;
  await openManage(page);

  await page.getByRole("button", { name: "Edit category Docs" }).click();
  const panel = page.getByRole("dialog");
  await panel.getByRole("button", { name: "Delete category" }).click();
  await panel.getByRole("button", { name: "Click again to delete" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true }).first()).toBeVisible();
  expect(api.saved.at(-1)?.body).toEqual({
    categories: [],
    services: [
      {
        url: "https://wiki.example.test/",
        name: "Wiki",
        beta: false,
        visibility: "restricted",
        audience: { groups: ["/members"] },
      },
    ],
  });
});

test("a category can't be left without an ID or with another's", async ({ page }) => {
  await fakeKeycloak(page);
  await fakeAdminApi(page);
  await openManage(page);

  await page.getByRole("button", { name: "Add category" }).click();
  const panel = page.getByRole("dialog");
  await panel.getByRole("textbox", { name: "Heading · English" }).fill("More");
  await panel.getByRole("textbox", { name: "ID" }).fill("docs");
  await panel.getByRole("button", { name: "Done" }).click();
  await expect(panel.getByText("Another category has this ID.")).toBeVisible();
  await panel.getByRole("textbox", { name: "ID" }).fill("");
  await panel.getByRole("button", { name: "Done" }).click();
  await expect(panel.getByText("A category needs an ID.")).toBeVisible();
  await panel.getByRole("textbox", { name: "ID" }).fill("more");
  await panel.getByRole("button", { name: "Done" }).click();
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Edit category More" })).toBeVisible();
});

test("a news import past the write limit waits and goes on", async ({ page }) => {
  await page.clock.install();
  await fakeKeycloak(page);
  await fakeAdminApi(page);
  const created: unknown[] = [];
  let refused = false;
  await page.route("**/api/v1/admin/news", (route) => {
    // The 11th write in a minute is refused once, as the Worker would.
    if (created.length === 10 && !refused) {
      refused = true;
      return route.fulfill({
        status: 429,
        headers: { "Retry-After": "60" },
        json: { error: { code: "rate_limited", message: "Too many requests" } },
      });
    }
    created.push(route.request().postDataJSON());
    return route.fulfill({
      status: 201,
      json: { id: created.length, version: 1, createdAt: "x", updatedAt: "x", ...route.request().postDataJSON() },
    });
  });
  await openManage(page);

  const news = Array.from({ length: 12 }, (_, i) => ({ text: `Item ${i + 1}`, date: "2026-12-01" }));
  await page.getByLabel("Import JSON").setInputFiles({
    name: "news.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ news })),
  });
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Import" }).click();
  await expect(dialog.getByText("Added 10 of 12. The API takes 10 changes a minute")).toBeVisible();
  await page.clock.runFor(61_000);
  await expect(page.getByText("Added 12 news items")).toBeVisible();
  expect(created).toHaveLength(12);
});

test("a background refresh keeps the draft until the admin discards it", async ({ page }) => {
  await page.clock.install();
  await fakeKeycloak(page);
  const api = await fakeAdminApi(page);
  await openManage(page);

  await page.getByRole("button", { name: "Edit Wiki" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Name · English" }).fill("Team wiki");
  await page.getByRole("dialog").getByRole("button", { name: "Done" }).click();

  api.version = 5;
  api.doc.services[0].name = "Updated wiki";
  await page.clock.fastForward(61_000);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));

  await expect(page.getByText("Someone else saved a newer version", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit Team wiki" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect(page.getByRole("button", { name: "Edit Updated wiki" })).toBeVisible();
  expect(api.saved).toHaveLength(0);
});

test("a save conflict keeps the draft until the admin discards it", async ({ page }) => {
  await fakeKeycloak(page);
  const api = await fakeAdminApi(page);
  await openManage(page);

  // Someone else saves first.
  api.version = 5;
  api.doc.services[0].url = "https://wiki2.example.test/";

  await page.getByRole("button", { name: "Edit Wiki" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Name · English" }).fill("Team wiki");
  await page.getByRole("dialog").getByRole("button", { name: "Done" }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Someone else changed this first")).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit Team wiki" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  expect(api.saved.at(-1)?.ifMatch).toBe('"4"');
  await page.getByRole("button", { name: "Discard changes" }).click();
  await expect(page.getByText("wiki2.example.test")).toBeVisible();
});

test("someone who isn't an admin gets no link and no editor", async ({ page }) => {
  await fakeKeycloak(page);
  await fakeAdminApi(page, { isAdmin: false });

  await page.goto("/");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("link", { name: "Open Wiki" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Manage" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "News" })).toHaveCount(0);

  await page.goto("/admin");
  await expect(page.getByText("Only admins can manage the home page's services.", { exact: false })).toBeVisible({
    timeout: 15_000,
  });
});

test("a news editor gets the news page and not the services", async ({ page }) => {
  await fakeKeycloak(page);
  await fakeAdminApi(page, { isAdmin: false, canEditNews: true });

  await page.goto("/");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("link", { name: "Manage" })).toHaveCount(0);
  await page.getByRole("link", { name: "News" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "News" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add news" })).toBeVisible();

  await page.goto("/admin");
  await expect(page.getByText("Only admins can manage the home page's services.", { exact: false })).toBeVisible({
    timeout: 15_000,
  });
});
