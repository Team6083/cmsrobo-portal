import { expect, test } from "@playwright/test";

/** Fails the test when the page logs that the CSP blocked something. */
export function failOnCspViolations() {
  let violations: string[] = [];
  test.beforeEach(({ page }) => {
    violations = [];
    page.on("console", (message) => {
      if (message.type() === "error" && /Content Security Policy/i.test(message.text())) {
        violations.push(message.text());
      }
    });
  });
  test.afterEach(() => {
    expect(violations).toEqual([]);
  });
}
