/** WCAG 2.2 AA check of the signed-in pages, including the dialogs on a product page. */

import { expect, test, type Page } from "@playwright/test";

import { expectNoA11yViolations, waitForContent } from "./axe";

const SIGNED_IN_PAGES = ["/dashboard", "/overview", "/approval", "/settings"];

test.skip(!process.env.E2E_CLERK_USER_EMAIL, "E2E_CLERK_USER_EMAIL is not set, so the signed-in pages are not checked.");

for (const path of SIGNED_IN_PAGES) {
  test(`${path} has no WCAG 2.2 AA violations`, async ({ page }) => {
    await page.goto(path);
    await waitForContent(page);
    await expectNoA11yViolations(page);
  });
}

// The product id differs per shop, so the test opens the first product the overview links to.
async function openFirstProduct(page: Page) {
  await page.goto("/overview");
  await waitForContent(page);
  const productLink = page.locator('a[href^="/products/"]').first();
  test.skip((await productLink.count()) === 0, "The test user's shop has no products.");
  await productLink.click();
  await page.waitForURL(/\/products\//);
  await waitForContent(page);
}

test("a product page has no WCAG 2.2 AA violations", async ({ page }) => {
  await openFirstProduct(page);
  await expectNoA11yViolations(page);
});

// axe only sees what is on screen, so every dialog in "Improve images" is opened and checked on its own.
test("the dialogs in Improve images have no WCAG 2.2 AA violations", async ({ page }) => {
  await openFirstProduct(page);

  const menuButton = page.getByRole("button", { name: "Improve images" });
  test.skip((await menuButton.count()) === 0, "This product has no Improve images menu.");

  await menuButton.click();
  await expectNoA11yViolations(page);
  const options = page.locator(`#${await menuButton.getAttribute("aria-controls")} button:enabled`);
  const optionCount = await options.count();
  await menuButton.click();

  for (let index = 0; index < optionCount; index++) {
    await menuButton.click();
    await options.nth(index).click();
    const dialog = page.locator("dialog[open]");
    await expect(dialog).toBeVisible();
    await expectNoA11yViolations(page, "dialog[open]");
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
});
