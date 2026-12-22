/** Runs axe on the current page against WCAG 2.2 A and AA, and fails the test with a readable list of violations. */

import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

// axe tags every rule with the WCAG version and level it comes from. WCAG 2.2 AA includes everything in 2.0 and 2.1.
const WCAG_22_AA_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"];

/**
 * Waits until no skeleton is left, so axe checks the real content and not the loading state. Not "networkidle":
 * Clerk keeps polling, so the network is never idle on its pages.
 */
export async function waitForContent(page: Page) {
  await page.waitForLoadState("load");
  await expect(page.locator('[role="status"]:has([class*="animate-pulse"])')).toHaveCount(0, { timeout: 30_000 });
}

/** Waits until Clerk's sign-in or sign-up form is drawn; Clerk renders it in the browser after the page loads. */
export async function waitForClerkForm(page: Page) {
  await expect(page.locator(".cl-formButtonPrimary")).toBeVisible({ timeout: 30_000 });
}

// A Clerk development instance (pk_test_ key) adds an orange "Development mode" strip to the "Secured by Clerk"
// footer, and its text fails contrast. Production instances do not show it, so it is left out on development keys only.
const IS_CLERK_DEV_INSTANCE = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith("pk_test_") ?? false;
const CLERK_DEV_FOOTER = ".cl-footerItem";

/** Checks the page, or only the part `include` points to (e.g. an open dialog). */
export async function expectNoA11yViolations(page: Page, include?: string) {
  let builder = new AxeBuilder({ page }).withTags(WCAG_22_AA_TAGS);
  if (include) builder = builder.include(include);
  if (IS_CLERK_DEV_INSTANCE) builder = builder.exclude(CLERK_DEV_FOOTER);
  const { violations } = await builder.analyze();

  const report = violations
    .map(
      (violation) =>
        `[${violation.impact}] ${violation.id}: ${violation.help}\n  ${violation.helpUrl}\n` +
        violation.nodes.map((node) => `  - ${node.target.join(" ")}\n    ${node.failureSummary}`).join("\n"),
    )
    .join("\n\n");

  expect(violations.length, `${violations.length} WCAG violations:\n\n${report}`).toBe(0);
}
