/**
 * The stored answers of the overlay check (image_overlay_check): reading and saving them, and turning an answer into
 * the issues the overview and the product page show.
 */

import "server-only";
import { sql } from "@/lib/db";
import type { ImageIssue } from "@/lib/image-requirements";
import { OVERLAY_CHECKS, type OverlayCheck, type OverlayResult } from "./client";

// The catalog rule behind each check. Those rules stay `not_checked` in the catalog: the check only runs where Ollama
// is set up, so most organizations never get an answer for them.
const RULE_FOR_CHECK = {
  promotionalOverlay: "promotional-overlay",
  watermark: "watermark",
  addedLogo: "added-logo",
} as const satisfies Record<OverlayCheck, ImageIssue["ruleId"]>;

const ISSUE_TEXT: Record<OverlayCheck, string> = {
  promotionalOverlay: "Promotional text found (AI)",
  watermark: "Watermark found (AI)",
  addedLogo: "Added logo found (AI)",
};

/** The stored answer of every checked image of the organization, by Instant media id. */
export async function getStoredOverlayChecks(orgId: string): Promise<Map<string, OverlayResult>> {
  const rows = await sql<{ instant_media_id: string; result: OverlayResult }[]>`
    SELECT instant_media_id, result
    FROM image_overlay_check
    WHERE auth_org_id = ${orgId}
  `;
  return new Map(rows.map((row) => [row.instant_media_id, row.result]));
}

/** The stored answer for one image, or null if it was never checked. */
export async function getStoredOverlayCheck(orgId: string, mediaId: string): Promise<OverlayResult | null> {
  const [row] = await sql<{ result: OverlayResult }[]>`
    SELECT result
    FROM image_overlay_check
    WHERE auth_org_id = ${orgId} AND instant_media_id = ${mediaId}
  `;
  return row?.result ?? null;
}

/** Saves the model's answer for one image, replacing an earlier answer. */
export async function saveOverlayCheck(
  orgId: string,
  mediaId: string,
  result: OverlayResult,
  model: string,
): Promise<void> {
  await sql`
    INSERT INTO image_overlay_check (auth_org_id, instant_media_id, result, model, checked_at)
    VALUES (${orgId}, ${mediaId}, ${sql.json(result)}, ${model}, now())
    ON CONFLICT (auth_org_id, instant_media_id)
    DO UPDATE SET result = EXCLUDED.result, model = EXCLUDED.model, checked_at = EXCLUDED.checked_at
  `;
}

/**
 * One "needs attention" issue per thing the model found. A warning and not an error, because the model can be wrong.
 * Takes null for an image that was never checked, so callers need no branch.
 */
export function overlayIssues(result: OverlayResult | null | undefined): ImageIssue[] {
  if (!result) return [];
  return OVERLAY_CHECKS.filter((check) => result[check]?.found).map((check) => ({
    ruleId: RULE_FOR_CHECK[check],
    severity: "attention",
    text: ISSUE_TEXT[check],
  }));
}
