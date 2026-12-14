/**
 * Alt text suggestions waiting for approval: asks Instant's AI for an image's alt text and saves it as a draft in
 * alt_text_suggestion. Used by the product page's dialog and the approval card's Generate again.
 */

import "server-only";
import { sql } from "@/lib/db";
import { InstantNoSubscriptionError } from "@/lib/instant/client";
import { suggestMediaAltText } from "@/lib/instant/media";

/** A draft as the approval card shows it. `id` is the alt_text_suggestion row. */
export type AltTextDraft = { id: string; text: string };

export type AltTextDraftResult = { ok: true; draft: AltTextDraft } | { ok: false; error: string };

export const NO_SUBSCRIPTION_MESSAGE = "Your Instant plan doesn't include AI suggestions. Check your plan in Instant.";

/** IDs are bigint, so only plain numbers are valid. */
export function isSuggestionId(value: string): boolean {
  return /^\d+$/.test(value);
}

/** The image's draft in the organization `orgId`, or null when it has none. */
export async function findAltTextDraft(orgId: string, mediaId: string): Promise<AltTextDraft | null> {
  const [draft] = await sql<AltTextDraft[]>`
    SELECT id, text
    FROM alt_text_suggestion
    WHERE auth_org_id = ${orgId}
      AND instant_media_id = ${mediaId}
      AND status = 'draft'
  `;
  return draft ?? null;
}

/**
 * Asks Instant's AI for the image's alt text and saves it as the image's draft, replacing an earlier draft of the same
 * image. The caller has checked that the image is on the product, and that `orgId` comes from auth().
 */
export async function createAltTextDraft(
  orgId: string,
  productId: string,
  mediaId: string,
): Promise<AltTextDraftResult> {
  try {
    const suggestions = await suggestMediaAltText(mediaId);
    // Instant suggests per locale. Only the first is kept, and Approve saves it in its own locale only, so a text the
    // user never saw is not written into another language. The catalogs we know write one language.
    const [first] = suggestions;
    if (!first) return { ok: false, error: "Instant had no alt text for this image. Try again." };

    // One statement, so two requests at once for the same image end with one draft (see the unique index).
    const [draft] = await sql<AltTextDraft[]>`
      INSERT INTO alt_text_suggestion (auth_org_id, instant_product_id, instant_media_id, locale, text)
      VALUES (${orgId}, ${productId}, ${mediaId}, ${first.locale}, ${first.text})
      ON CONFLICT (auth_org_id, instant_media_id) WHERE status = 'draft'
      DO UPDATE SET instant_product_id = EXCLUDED.instant_product_id,
                    locale = EXCLUDED.locale,
                    text = EXCLUDED.text,
                    created_at = now()
      RETURNING id, text
    `;
    return { ok: true, draft };
  } catch (e) {
    console.error(`Suggesting alt text for media ${mediaId} on ${productId} failed:`, e);
    if (e instanceof InstantNoSubscriptionError) return { ok: false, error: NO_SUBSCRIPTION_MESSAGE };
    return { ok: false, error: "Could not get an alt text suggestion. Try again." };
  }
}
