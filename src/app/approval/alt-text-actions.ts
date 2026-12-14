'use server';
/**
 * Server actions for the alt text approval card: approve a suggestion (saved in Instant and put in its Review), reject
 * it, undo the rejection, or ask Instant's AI again. Every query matches only suggestions of the active organization.
 */

import { auth } from "@clerk/nextjs/server";
import { sql } from "@/lib/db";
import { ALT_TEXT_MAX_LENGTH } from "@/lib/alt-text";
import { createAltTextDraft, isSuggestionId, type AltTextDraftResult } from "@/lib/alt-text-suggestion";
import { nominateForReview, setMediaAltText } from "@/lib/instant/media";
import { isMediaOnProduct } from "@/lib/instant/products";
import type { ApprovalResult } from "./actions";

/** Also used when the row is in another organization, so the message does not reveal that it exists. */
const STALE_SUGGESTION_ERROR = "The alt text was not found or has already been handled. Reload the page to see it.";

const GONE_ERROR = "The image is no longer on the product, so its alt text was removed.";

type ClaimedSuggestion = { instant_product_id: string; instant_media_id: string; locale: string };

/**
 * Approves a draft with the text the user reviewed, which may be edited, saves it in Instant in the suggestion's locale
 * only, and puts it in Instant's next Review, where the merchant releases it to the shop.
 */
export async function approveAltTextSuggestion(
  idFromBrowser: string,
  textFromBrowser: string,
): Promise<ApprovalResult> {
  // 1. Validate input from the browser.
  const id = String(idFromBrowser);
  if (!isSuggestionId(id)) return { ok: false, error: "Invalid alt text." };
  const text = String(textFromBrowser).trim();
  if (text === "") return { ok: false, error: "Write an alt text first." };
  if (text.length > ALT_TEXT_MAX_LENGTH) {
    return { ok: false, error: `The alt text must be at most ${ALT_TEXT_MAX_LENGTH} characters.` };
  }

  // 2. Who is asking?
  const { orgId } = await auth();
  if (!orgId) return { ok: false, error: "Select an organization first." };

  // 3. Claim the draft. Only one request can move it out of 'draft', so a double click or a second tab cannot save it
  // twice. The locale is the row's, from Instant, so the browser cannot choose a locale to write into.
  let claimed: ClaimedSuggestion;
  try {
    const [row] = await sql<ClaimedSuggestion[]>`
      UPDATE alt_text_suggestion
      SET status = 'approved', text = ${text}, decided_at = now()
      WHERE id = ${id}
        AND auth_org_id = ${orgId}
        AND status = 'draft'
      RETURNING instant_product_id, instant_media_id, locale
    `;
    if (!row) return { ok: false, error: STALE_SUGGESTION_ERROR };
    claimed = row;
  } catch (e) {
    console.error(`Approving alt text ${id} failed:`, e);
    return { ok: false, error: "The alt text could not be approved. Try again." };
  }

  // 4. Save it in Instant. On failure the row goes back to a draft, so the card can try again.
  try {
    if (!(await isMediaOnProduct(claimed.instant_product_id, claimed.instant_media_id))) {
      // Nothing can be saved on an image that is gone, so the suggestion is removed instead of waiting forever.
      await sql`DELETE FROM alt_text_suggestion WHERE id = ${id} AND auth_org_id = ${orgId}`;
      return { ok: false, error: GONE_ERROR };
    }
    await setMediaAltText(claimed.instant_media_id, [claimed.locale], text);
  } catch (e) {
    console.error(`Saving alt text ${id} on media ${claimed.instant_media_id} in Instant failed:`, e);
    await backToDraft(id, orgId);
    return { ok: false, error: "Could not save the alt text in Instant. Try again." };
  }

  // 5. Instant does not put API changes in its Review on its own. The text is already saved, so a failure here is only
  // logged: the merchant can still nominate the image in Instant.
  try {
    await nominateForReview([claimed.instant_product_id], [claimed.instant_media_id]);
  } catch (e) {
    console.error(`Media ${claimed.instant_media_id} has a new alt text, but nominating it for the Review failed:`, e);
  }
  return { ok: true };
}

/** Puts an approved suggestion whose save failed back to draft. Only logged if that fails too (e.g. a newer draft). */
async function backToDraft(id: string, orgId: string): Promise<void> {
  try {
    await sql`
      UPDATE alt_text_suggestion
      SET status = 'draft', decided_at = NULL
      WHERE id = ${id} AND auth_org_id = ${orgId} AND status = 'approved'
    `;
  } catch (e) {
    console.error(`Alt text ${id} is approved but not in Instant, and could not be put back to draft:`, e);
  }
}

/** Rejects a draft. Nothing is sent to Instant. */
export async function rejectAltTextSuggestion(idFromBrowser: string): Promise<ApprovalResult> {
  const id = String(idFromBrowser);
  if (!isSuggestionId(id)) return { ok: false, error: "Invalid alt text." };
  const { orgId } = await auth();
  if (!orgId) return { ok: false, error: "Select an organization first." };

  try {
    const rows = await sql`
      UPDATE alt_text_suggestion
      SET status = 'rejected', decided_at = now()
      WHERE id = ${id} AND auth_org_id = ${orgId} AND status = 'draft'
      RETURNING id
    `;
    return rows.length > 0 ? { ok: true } : { ok: false, error: STALE_SUGGESTION_ERROR };
  } catch (e) {
    console.error(`Rejecting alt text ${id} failed:`, e);
    return { ok: false, error: "The alt text could not be rejected. Try again." };
  }
}

/** Makes a rejected suggestion a draft again. Refused when the image got a newer draft meanwhile. */
export async function undoRejectAltTextSuggestion(idFromBrowser: string): Promise<ApprovalResult> {
  const id = String(idFromBrowser);
  if (!isSuggestionId(id)) return { ok: false, error: "Invalid alt text." };
  const { orgId } = await auth();
  if (!orgId) return { ok: false, error: "Select an organization first." };

  try {
    // NOT EXISTS keeps the one-draft-per-image index from failing the statement: a newer draft wins.
    const rows = await sql`
      UPDATE alt_text_suggestion s
      SET status = 'draft', decided_at = NULL
      WHERE s.id = ${id} AND s.auth_org_id = ${orgId} AND s.status = 'rejected'
        AND NOT EXISTS (
          SELECT 1 FROM alt_text_suggestion d
          WHERE d.auth_org_id = s.auth_org_id AND d.instant_media_id = s.instant_media_id AND d.status = 'draft'
        )
      RETURNING s.id
    `;
    return rows.length > 0
      ? { ok: true }
      : { ok: false, error: "The image has a newer alt text waiting, or this one was not found. Reload the page." };
  } catch (e) {
    console.error(`Undoing the rejection of alt text ${id} failed:`, e);
    return { ok: false, error: "The rejection could not be undone. Try again." };
  }
}

/** Asks Instant's AI again for a draft's image. The new text replaces the draft's text on the same row. */
export async function regenerateAltTextSuggestion(idFromBrowser: string): Promise<AltTextDraftResult> {
  const id = String(idFromBrowser);
  if (!isSuggestionId(id)) return { ok: false, error: "Invalid alt text." };
  const { orgId } = await auth();
  if (!orgId) return { ok: false, error: "Select an organization first." };

  let draft: { instant_product_id: string; instant_media_id: string };
  try {
    const [row] = await sql<(typeof draft)[]>`
      SELECT instant_product_id, instant_media_id
      FROM alt_text_suggestion
      WHERE id = ${id} AND auth_org_id = ${orgId} AND status = 'draft'
    `;
    if (!row) return { ok: false, error: STALE_SUGGESTION_ERROR };
    draft = row;
    if (!(await isMediaOnProduct(draft.instant_product_id, draft.instant_media_id))) {
      await sql`DELETE FROM alt_text_suggestion WHERE id = ${id} AND auth_org_id = ${orgId} AND status = 'draft'`;
      return { ok: false, error: GONE_ERROR };
    }
  } catch (e) {
    console.error(`Reading alt text ${id} before asking again failed:`, e);
    return { ok: false, error: "Could not get an alt text suggestion. Try again." };
  }
  return createAltTextDraft(orgId, draft.instant_product_id, draft.instant_media_id);
}
