/** WCAG 2.2 AA check of the pages a signed-out visitor can open. */

import { test } from "@playwright/test";

import { expectNoA11yViolations, waitForClerkForm, waitForContent } from "./axe";

const PUBLIC_PAGES = ["/", "/terms", "/privacy"];
const CLERK_PAGES = ["/sign-in", "/sign-up"];

for (const path of PUBLIC_PAGES) {
  test(`${path} has no WCAG 2.2 AA violations`, async ({ page }) => {
    await page.goto(path);
    await waitForContent(page);
    await expectNoA11yViolations(page);
  });
}

// Clerk draws these forms. A violation inside them is Clerk's to fix, but it still counts against the app.
for (const path of CLERK_PAGES) {
  test(`${path} has no WCAG 2.2 AA violations`, async ({ page }) => {
    await page.goto(path);
    await waitForClerkForm(page);
    await expectNoA11yViolations(page);
  });
}
