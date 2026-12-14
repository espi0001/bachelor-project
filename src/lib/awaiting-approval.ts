/**
 * Which generated images the approval page lists, shared by that page and the counts on the overview and
 * product page, so they always agree.
 */

import "server-only";
import { sql } from "@/lib/db";

/**
 * SQL condition on `generated_image gi`: a draft, or approved but not yet in Instant (uploading now, or the upload
 * failed). Use it inside a query that also filters on auth_org_id.
 */
export function awaitingApprovalCondition() {
  return sql`(gi.status = 'draft' OR (gi.status = 'approved' AND gi.instant_media_id IS NULL))`;
}

/** How many images the approval page lists for the organization `orgId`. */
export async function countAwaitingApproval(orgId: string): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count
    FROM generated_image gi
    WHERE gi.auth_org_id = ${orgId}
      AND ${awaitingApprovalCondition()}
  `;
  return row.count;
}

/** How many images the approval page lists for one product of the organization `orgId`. */
export async function countAwaitingApprovalForProduct(orgId: string, productId: string): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    SELECT count(*)::int AS count
    FROM generated_image gi
    WHERE gi.auth_org_id = ${orgId}
      AND gi.instant_product_id = ${productId}
      AND ${awaitingApprovalCondition()}
  `;
  return row.count;
}
