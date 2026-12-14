/**
 * Alt text suggestions waiting for approval: asks Instant's AI for an image's alt text and saves it as a draft in
 * alt_text_suggestion. Used by the product page's dialog and the approval card's Generate again.
 */

import "server-only";
import { sql } from "@/lib/db";
import { InstantNoSubscriptionError } from "@/lib/instant/client";
import { suggestMediaAltText } from "@/lib/instant/media";

/**
 * A draft as the approval card shows it. `id` is the alt_text_suggestion row. `revision` names the text the card shows:
 * Generate again puts a new text (and locale) on the same row, so Approve and Reject send it and only act on that text.
 */
export type AltTextDraft = { id: string; text: string; revision: string };

/**
 * SQL for a draft's revision: created_at in microseconds, as text. Every new text on a row sets created_at again.
 * Microseconds and text, because a JavaScript Date only keeps milliseconds, so it could not be compared exactly.
 */
export function revisionOf() {
  return sql`(extract(epoch from alt_text_suggestion.created_at) * 1000000)::bigint::text`;
}

/** Revisions are whole numbers, as revisionOf makes them. */
export function isRevision(value: string): boolean {
  return /^\d+$/.test(value);
}

export type AltTextDraftResult = { ok: true; draft: AltTextDraft } | { ok: false; error: string };

export const NO_SUBSCRIPTION_MESSAGE = "Your Instant plan doesn't include AI suggestions. Check your plan in Instant.";

/**
 * How long an Approve may run before its claim on the draft counts as dead, as a Postgres interval. Vercel stops a
 * function after 300 seconds at most, so a claim older than this belongs to a request that no longer runs.
 */
export const ALT_TEXT_APPROVE_TIMEOUT = "5 minutes";

/** SQL condition on `alt_text_suggestion`: no Approve is saving the row in Instant right now. */
export function notBeingApproved() {
  return sql`(alt_text_suggestion.approve_started_at IS NULL
    OR alt_text_suggestion.approve_started_at < now() - ${ALT_TEXT_APPROVE_TIMEOUT}::interval)`;
}

/** Returned when Approve is saving the row right now, e.g. from another tab. */
export const BEING_APPROVED_ERROR = "The alt text is being saved in Instant right now. Try again in a moment.";

/** IDs are bigint, so only plain numbers are valid. */
export function isSuggestionId(value: string): boolean {
  return /^\d+$/.test(value);
}

/** The image's draft in the organization `orgId`, or null when it has none. */
export async function findAltTextDraft(orgId: string, mediaId: string): Promise<AltTextDraft | null> {
  const [draft] = await sql<AltTextDraft[]>`
    SELECT id, text, ${revisionOf()} AS revision
    FROM alt_text_suggestion
    WHERE auth_org_id = ${orgId}
      AND instant_media_id = ${mediaId}
      AND status = 'draft'
  `;
  return draft ?? null;
}

/** Also used when the row is in another organization, so the message does not reveal that it exists. */
export const STALE_SUGGESTION_ERROR =
  "The alt text was not found or has already been handled. Reload the page to see it.";

/** Asks Instant's AI for the image's alt text, or says why there is none. */
async function askInstant(
  productId: string,
  mediaId: string,
): Promise<{ ok: true; locale: string; text: string } | { ok: false; error: string }> {
  try {
    // Instant suggests per locale. Only the first is kept, and Approve saves it in its own locale only, so a text the
    // user never saw is not written into another language. The catalogs we know write one language.
    const [first] = await suggestMediaAltText(mediaId);
    if (!first) return { ok: false, error: "Instant had no alt text for this image. Try again." };
    return { ok: true, locale: first.locale, text: first.text };
  } catch (e) {
    console.error(`Suggesting alt text for media ${mediaId} on ${productId} failed:`, e);
    if (e instanceof InstantNoSubscriptionError) return { ok: false, error: NO_SUBSCRIPTION_MESSAGE };
    return { ok: false, error: "Could not get an alt text suggestion. Try again." };
  }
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
  const suggestion = await askInstant(productId, mediaId);
  if (!suggestion.ok) return suggestion;
  try {
    // One statement, so two requests at once for the same image end with one draft (see the unique index).
    const [draft] = await sql<AltTextDraft[]>`
      INSERT INTO alt_text_suggestion (auth_org_id, instant_product_id, instant_media_id, locale, text)
      VALUES (${orgId}, ${productId}, ${mediaId}, ${suggestion.locale}, ${suggestion.text})
      ON CONFLICT (auth_org_id, instant_media_id) WHERE status = 'draft'
      DO UPDATE SET instant_product_id = EXCLUDED.instant_product_id,
                    locale = EXCLUDED.locale,
                    text = EXCLUDED.text,
                    created_at = now()
      -- A draft that Approve is saving keeps the text the user approved.
      WHERE ${notBeingApproved()}
      RETURNING id, text, ${revisionOf()} AS revision
    `;
    return draft ? { ok: true, draft } : { ok: false, error: BEING_APPROVED_ERROR };
  } catch (e) {
    console.error(`Saving the alt text suggestion for media ${mediaId} failed:`, e);
    return { ok: false, error: "Could not save the alt text suggestion. Try again." };
  }
}

/**
 * Asks Instant's AI again for the image of the draft `id` and puts the new text on that same row. If the row was
 * approved or rejected while Instant worked, nothing is saved, so the card never ends up showing one row's text with
 * another row's id. The caller has checked the row's organization and image.
 */
export async function replaceAltTextDraft(
  orgId: string,
  id: string,
  productId: string,
  mediaId: string,
): Promise<AltTextDraftResult> {
  const suggestion = await askInstant(productId, mediaId);
  if (!suggestion.ok) return suggestion;
  try {
    const [draft] = await sql<AltTextDraft[]>`
      UPDATE alt_text_suggestion
      SET locale = ${suggestion.locale}, text = ${suggestion.text}, created_at = now()
      WHERE id = ${id} AND auth_org_id = ${orgId} AND status = 'draft' AND ${notBeingApproved()}
      RETURNING id, text, ${revisionOf()} AS revision
    `;
    return draft ? { ok: true, draft } : { ok: false, error: STALE_SUGGESTION_ERROR };
  } catch (e) {
    console.error(`Saving the new alt text suggestion ${id} failed:`, e);
    return { ok: false, error: "Could not save the alt text suggestion. Try again." };
  }
}
