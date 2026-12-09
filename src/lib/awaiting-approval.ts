/**
 * Which generated images the approval page lists, shared by that page and the overview's count,
 * so the two always agree.
 */

import "server-only";
import { sql } from "@/lib/db";

/**
 * SQL condition on `generated_image gi`: a draft. Sending approved images to Instant is not built yet, so an approved
 * image leaves the page; when it is, a failed send comes back here to be retried.
 * Use it inside a query that also filters on auth_org_id.
 */
export function awaitingApprovalCondition() {
  return sql`gi.status = 'draft'`;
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
