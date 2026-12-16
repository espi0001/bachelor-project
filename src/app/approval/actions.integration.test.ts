/** Integration test: an organization cannot reject another organization's image. */

import { afterAll, expect, it } from "vitest";

import { rejectImage } from "@/app/approval/actions";
import { sql } from "@/lib/db";
import { actAsOrganization, deleteTestRows, insertDraftImage, testOrgId } from "@/test/integration-helpers";

const orgA = testOrgId();
const orgB = testOrgId();

async function statusOf(imageId: string): Promise<string> {
  const [row] = await sql<{ status: string }[]>`SELECT status FROM generated_image WHERE id = ${imageId}`;
  return row.status;
}

afterAll(async () => {
  await deleteTestRows([orgA, orgB]);
  await sql.end();
});

it("refuses to reject another organization's image and leaves its status unchanged", async () => {
  // Arrange
  const image = await insertDraftImage(orgA);
  actAsOrganization(orgB);

  // Act
  const result = await rejectImage(image.id, image.storagePath);

  // Assert
  expect(result.ok).toBe(false);
  expect(await statusOf(image.id)).toBe("draft");
});

it("rejects the organization's own image", async () => {
  // Arrange
  const image = await insertDraftImage(orgA);
  actAsOrganization(orgA);

  // Act
  const result = await rejectImage(image.id, image.storagePath);

  // Assert
  expect(result.ok).toBe(true);
  expect(await statusOf(image.id)).toBe("rejected");
});
