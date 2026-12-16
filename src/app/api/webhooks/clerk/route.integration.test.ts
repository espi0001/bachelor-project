/** Integration test: the Clerk webhook refuses a bad signature and deletes only the deleted organization's settings. */

import { randomUUID } from "node:crypto";

import { NextRequest } from "next/server";
import { Webhook } from "standardwebhooks";
import { afterAll, beforeEach, expect, it } from "vitest";

import { POST } from "@/app/api/webhooks/clerk/route";
import { sql } from "@/lib/db";
import { deleteTestRows, testOrgId } from "@/test/integration-helpers";

const SIGNING_SECRET = `whsec_${Buffer.from("integration-test-signing-secret").toString("base64")}`;
const OTHER_SECRET = `whsec_${Buffer.from("not-the-clerk-signing-secret").toString("base64")}`;
process.env.CLERK_WEBHOOK_SIGNING_SECRET = SIGNING_SECRET;

const orgA = testOrgId();
const orgB = testOrgId();

function organizationDeletedRequest(orgId: string, secret: string): NextRequest {
  const body = JSON.stringify({ object: "event", type: "organization.deleted", data: { id: orgId, deleted: true } });
  const id = `msg_${randomUUID()}`;
  const timestamp = new Date();
  return new NextRequest("http://localhost/api/webhooks/clerk", {
    method: "POST",
    body,
    headers: {
      "content-type": "application/json",
      "svix-id": id,
      "svix-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
      "svix-signature": new Webhook(secret).sign(id, timestamp, body),
    },
  });
}

async function settingsOwners(): Promise<string[]> {
  const rows = await sql<{ auth_org_id: string }[]>`
    SELECT auth_org_id FROM organization_settings WHERE auth_org_id IN ${sql([orgA, orgB])} ORDER BY auth_org_id
  `;
  return rows.map((row) => row.auth_org_id);
}

beforeEach(async () => {
  await deleteTestRows([orgA, orgB]);
  await sql`INSERT INTO organization_settings (auth_org_id) VALUES (${orgA}), (${orgB})`;
});

afterAll(async () => {
  await deleteTestRows([orgA, orgB]);
  await sql.end();
});

it("answers 400 to a bad signature and deletes nothing", async () => {
  // Arrange
  const request = organizationDeletedRequest(orgA, OTHER_SECRET);

  // Act
  const response = await POST(request);

  // Assert
  expect(response.status).toBe(400);
  expect(await settingsOwners()).toEqual([orgA, orgB].sort());
});

it("deletes only the deleted organization's settings", async () => {
  // Arrange
  const request = organizationDeletedRequest(orgA, SIGNING_SECRET);

  // Act
  const response = await POST(request);

  // Assert
  expect(response.status).toBe(200);
  expect(await settingsOwners()).toEqual([orgB]);
});
