import { clerk } from "@clerk/testing/playwright";
import { expect, test } from "@playwright/test";

const NO_SHOP = "No shop is connected to this organization in Instant.";

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is missing. Add it to .env.local.`);
  return value;
}

test("shows a product on the overview for a signed-in user", async ({ page }) => {
  const email = requiredEnv("E2E_CLERK_USER_EMAIL");
  // A fresh browser is a new device. Device Trust stops a typed password there.
  await page.goto("/");
  await clerk.signIn({ page, emailAddress: email });
  await page.goto("/overview");
  await expect(page.getByText(NO_SHOP)).toHaveCount(0);
  const product = page.locator('a[href^="/products/"]');
  await expect(product.first()).toBeVisible();
  await expect(product.first()).toHaveText(/\S/);
});
