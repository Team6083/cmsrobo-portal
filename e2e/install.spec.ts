import { expect, test } from "@playwright/test";

import { failOnCspViolations } from "./csp";

failOnCspViolations();

test("Chromium finds the portal installable", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Team services" })).toBeVisible();

  const response = await page.request.get("/manifest.webmanifest");
  expect(response.headers()["content-type"]).toBe("application/manifest+json");
  expect((await response.json()).name).toBe("Portal · Example Robotics");

  const cdp = await page.context().newCDPSession(page);
  const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
  expect(installabilityErrors).toEqual([]);
});

test("the header offers the browser's install dialog, signed in or not", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  const install = page.getByRole("button", { name: "Install app" });
  await expect(install).toHaveCount(0);

  // Headless Chromium never offers to install on its own: offer it as Chromium would.
  const offered = await page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(event, {
      prompt: async () => {
        (window as unknown as { prompted: boolean }).prompted = true;
        return { outcome: "accepted" };
      },
    });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  });
  // The button takes the place of the browser's own banner.
  expect(offered).toBe(true);

  await install.click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { prompted?: boolean }).prompted))
    .toBe(true);

  // An offer prompts once; the button goes until the browser offers again.
  await expect(install).toHaveCount(0);
});
