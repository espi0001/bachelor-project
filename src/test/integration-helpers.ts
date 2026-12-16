/** Shared setup for the integration tests: test organizations, the signed-in organization and test rows. */

import { randomUUID } from "node:crypto";

import { auth } from "@clerk/nextjs/server";
import { vi } from "vitest";

import { sql } from "@/lib/db";

/** A new organization ID that no real organization has, so the test's rows never mix with real data. */
export function testOrgId(): string {
  return `org_test_${randomUUID()}`;
}

/** Makes `auth()` return `orgId`, as if a member of that organization made the request. */
export function actAsOrganization(orgId: string) {
  vi.mocked(auth).mockResolvedValue({ orgId } as unknown as Awaited<ReturnType<typeof auth>>);
}

/** Inserts a draft generated image of an Instant product owned by `orgId`. */
export async function insertDraftImage(orgId: string): Promise<{ id: string; storagePath: string }> {
  const storagePath = `${orgId}/${randomUUID()}/${randomUUID()}.png`;
  const [row] = await sql<{ id: string }[]>`
    INSERT INTO generated_image (auth_org_id, instant_product_id, type, source_image_id, storage_path)
    VALUES (${orgId}, ${randomUUID()}, 'packshot', ${randomUUID()}, ${storagePath})
    RETURNING id
  `;
  return { id: String(row.id), storagePath };
}

/** Deletes every row the test organizations own. */
export async function deleteTestRows(orgIds: string[]) {
  await sql`DELETE FROM generated_image WHERE auth_org_id IN ${sql(orgIds)}`;
  await sql`DELETE FROM alt_text_suggestion WHERE auth_org_id IN ${sql(orgIds)}`;
  await sql`DELETE FROM organization_settings WHERE auth_org_id IN ${sql(orgIds)}`;
}
