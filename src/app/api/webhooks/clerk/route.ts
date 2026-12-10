/**
 * Webhook from Clerk: when an organization is deleted, deletes its settings. Its products and images live in
 * Instant, which handles the organization on its own side.
 */

import type { NextRequest } from 'next/server';
import { verifyWebhook } from '@clerk/nextjs/webhooks';
import { sql } from '@/lib/db';

export async function POST(request: NextRequest) {
  let event: Awaited<ReturnType<typeof verifyWebhook>>;
  try {
    // Checks the Svix signature with CLERK_WEBHOOK_SIGNING_SECRET, so only Clerk can call this route.
    event = await verifyWebhook(request);
  } catch {
    return new Response('Invalid signature', { status: 400 });
  }

  // Other events are acknowledged, so Clerk does not retry them.
  if (event.type !== 'organization.deleted') return new Response('Ignored', { status: 200 });

  const orgId = event.data.id;
  if (!orgId) return new Response('Missing organization id', { status: 400 });

  // An org that never saved settings deletes no rows, which is fine.
  await sql`DELETE FROM organization_settings WHERE auth_org_id = ${orgId}`;

  return new Response('OK', { status: 200 });
}
