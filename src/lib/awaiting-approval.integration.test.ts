/** Integration test: the approval count includes only the organization's own images and alt texts. */

import { randomUUID } from "node:crypto";

import { afterAll, expect, it } from "vitest";

import { countAwaitingApproval } from "@/lib/awaiting-approval";
import { sql } from "@/lib/db";
import { deleteTestRows, insertDraftImage, testOrgId } from "@/test/integration-helpers";

const orgA = testOrgId();
const orgB = testOrgId();

async function insertDraftAltText(orgId: string) {
  await sql`
    INSERT INTO alt_text_suggestion (auth_org_id, instant_product_id, instant_media_id, locale, text)
    VALUES (${orgId}, ${randomUUID()}, ${randomUUID()}, 'da', 'A test alt text')
  `;
}

afterAll(async () => {
  await deleteTestRows([orgA, orgB]);
  await sql.end();
});

it("counts only the organization's own images and alt texts", async () => {
  // Arrange
  await insertDraftImage(orgA);
  await insertDraftImage(orgA);
  await insertDraftAltText(orgA);
  await insertDraftImage(orgB);
  await insertDraftAltText(orgB);

  // Act
  const countA = await countAwaitingApproval(orgA);
  const countB = await countAwaitingApproval(orgB);

  // Assert
  expect(countA).toBe(3);
  expect(countB).toBe(2);
});
