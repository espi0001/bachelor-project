/** Signs the test user in once with Clerk and saves the session, so the signed-in tests start logged in. */

import { clerk, clerkSetup } from "@clerk/testing/playwright";
import { test as setup } from "@playwright/test";

import { AUTH_FILE } from "./auth-file";

setup("sign in the test user", async ({ page }) => {
  const emailAddress = process.env.E2E_CLERK_USER_EMAIL;
  setup.skip(!emailAddress, "E2E_CLERK_USER_EMAIL is not set, so the signed-in pages are not checked.");

  // Gets a testing token from Clerk, so the sign-in is not stopped by Clerk's bot protection.
  await clerkSetup();

  // clerk.signIn needs a public page that loads Clerk.
  await page.goto("/");
  // Signs in with a sign-in token made with CLERK_SECRET_KEY, so the test user needs no password.
  await clerk.signIn({ page, emailAddress: emailAddress! });

  // Almost every page shows "Select an organization first." without an active organization.
  await page.evaluate(async () => {
    const memberships = await window.Clerk.user?.getOrganizationMemberships();
    const organization = memberships?.data[0]?.organization;
    if (!organization) throw new Error("The test user is not a member of any organization.");
    await window.Clerk.setActive({ organization: organization.id });
  });

  await page.context().storageState({ path: AUTH_FILE });
});
