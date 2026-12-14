/**
 * What the approval page lists (generated images and alt text drafts), shared by that page and the counts on the
 * overview and product page, so they always agree.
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

/** How many items (images and alt texts) the approval page lists for the organization `orgId`. */
export async function countAwaitingApproval(orgId: string): Promise<number> {
  const [row] = await sql<{ count: number }[]>`
    SELECT
      (SELECT count(*) FROM generated_image gi WHERE gi.auth_org_id = ${orgId} AND ${awaitingApprovalCondition()})
      + (SELECT count(*) FROM alt_text_suggestion WHERE auth_org_id = ${orgId} AND status = 'draft')
      AS count
  `;
  // count() is bigint, which postgres.js returns as a string.
  return Number(row.count);
}

/** What the approval page lists for one product of the organization `orgId`. */
export type ProductAwaitingApproval = { images: number; altTexts: number };

/** How many images and alt texts the approval page lists for one product of the organization `orgId`. */
export async function countAwaitingApprovalForProduct(
  orgId: string,
  productId: string,
): Promise<ProductAwaitingApproval> {
  const [row] = await sql<{ images: number; alt_texts: number }[]>`
    SELECT
      (SELECT count(*)::int FROM generated_image gi
       WHERE gi.auth_org_id = ${orgId} AND gi.instant_product_id = ${productId} AND ${awaitingApprovalCondition()})
        AS images,
      (SELECT count(*)::int FROM alt_text_suggestion
       WHERE auth_org_id = ${orgId} AND instant_product_id = ${productId} AND status = 'draft')
        AS alt_texts
  `;
  return { images: row.images, altTexts: row.alt_texts };
}
