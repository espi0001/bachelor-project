/**
 * Which generated images the approval page lists, shared by that page and the overview's count,
 * so the two always agree.
 */

import "server-only";
import { sql } from "@/lib/db";

/**
 * SQL condition on `generated_image gi`: a draft, or approved but not yet in Shopify
 * (uploading now, or the upload failed). Use it inside a query that also filters on auth_org_id.
 */
export function awaitingApprovalCondition() {
  return sql`(gi.status = 'draft' OR (gi.status = 'approved' AND gi.shopify_media_id IS NULL))`;
}

/** How many images the approval page lists for the store owned by `orgId`. */
export async function countAwaitingApproval(orgId: string): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count
    FROM generated_image gi
    JOIN store s ON s.id = gi.store_id
    WHERE s.auth_org_id = ${orgId}
      AND ${awaitingApprovalCondition()}
  `;
  return row.count;
}
