import { expect, test } from "@playwright/test";

import { failOnCspViolations } from "./csp";
import { fakeKeycloak } from "./keycloak";

failOnCspViolations();

test("Chromium finds the portal installable", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Team services" })).toBeVisible();

  const manifest = await (await page.request.get("/manifest.webmanifest")).json();
  expect(manifest.name).toBe("Portal · Example Robotics");

  const cdp = await page.context().newCDPSession(page);
  const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
  expect(installabilityErrors).toEqual([]);
});

test("the account menu offers the browser's install dialog", async ({ page }) => {
  await fakeKeycloak(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in" }).click();
  const account = page.getByRole("button", { name: /Ada Lovelace/ });
  await expect(account).toBeVisible();

  // Headless Chromium never offers to install on its own: offer it as Chromium would.
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(event, {
      prompt: async () => {
        (window as unknown as { prompted: boolean }).prompted = true;
        return { outcome: "accepted" };
      },
    });
    window.dispatchEvent(event);
  });

  await account.click();
  await page.getByRole("menuitem", { name: "Install app" }).click();
  expect(await page.evaluate(() => (window as unknown as { prompted?: boolean }).prompted)).toBe(true);

  // An offer prompts once; the item goes until the browser offers again.
  await account.click();
  await expect(page.getByRole("menuitem", { name: "Sign out" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Install app" })).toHaveCount(0);
});
