'use server';
/**
 * Server actions for the alt text approval card: approve a suggestion (saved in Instant and put in its Review), reject
 * it, undo the rejection, or ask Instant's AI again. Every query matches only suggestions of the active organization.
 */

import { auth } from "@clerk/nextjs/server";
import { sql } from "@/lib/db";
import { ALT_TEXT_MAX_LENGTH } from "@/lib/alt-text";
import {
  isRevision,
  isSuggestionId,
  notBeingApproved,
  revisionOf,
  replaceAltTextDraft,
  type AltTextDraftResult,
} from "@/lib/alt-text-suggestion";
import { nominateForReview, setMediaAltText } from "@/lib/instant/media";
import { recheckProductAfterResponse } from "@/lib/instant/image-check";
import { isMediaOnProduct } from "@/lib/instant/products";
import type { ApprovalResult } from "./actions";

/** A draft that is not found, handled, claimed by an Approve running right now, or given a newer suggestion. */
const STALE_OR_SAVING_ERROR =
  "The alt text was not found, has a newer suggestion, has already been handled, or is being saved right now. " +
  "Reload the page to see it.";

const GONE_ERROR = "The image is no longer on the product, so its alt text was removed.";

type DraftToApprove = { instant_product_id: string; instant_media_id: string; locale: string };

/**
 * Approves a draft with the text the user reviewed, which may be edited, saves it in Instant in the suggestion's locale
 * only, and puts it in Instant's next Review, where the merchant releases it to the shop.
 *
 * The draft is claimed first (approve_started_at), so Reject and Generate again from another tab wait until this ends.
 * It is marked approved only after Instant has the text. A request cut off in between leaves a claimed draft, which
 * counts as free again after ALT_TEXT_APPROVE_TIMEOUT; approving it again saves the same text once more, which changes
 * nothing in Instant.
 */
export async function approveAltTextSuggestion(
  idFromBrowser: string,
  revisionFromBrowser: string,
  textFromBrowser: string,
): Promise<ApprovalResult> {
  // 1. Validate input from the browser. The revision is the suggestion the user saw (see AltTextDraft).
  const id = String(idFromBrowser);
  const revision = String(revisionFromBrowser);
  if (!isSuggestionId(id) || !isRevision(revision)) return { ok: false, error: "Invalid alt text." };
  const text = String(textFromBrowser).trim();
  if (text === "") return { ok: false, error: "Write an alt text first." };
  if (text.length > ALT_TEXT_MAX_LENGTH) {
    return { ok: false, error: `The alt text must be at most ${ALT_TEXT_MAX_LENGTH} characters.` };
  }

  // 2. Who is asking?
  const { orgId } = await auth();
  if (!orgId) return { ok: false, error: "Select an organization first." };

  // 3. Claim the draft. One statement checks and claims, so two approvals at once cannot both save. The revision check
  // makes sure the locale is the one of the suggestion the user saw, not of a newer one from Generate again. The image
  // and locale come from the row, so the browser cannot choose where the text goes. The text is saved with the claim,
  // so a request cut off after Instant has it leaves the reviewed text on the draft, not the AI's.
  let draft: DraftToApprove;
  try {
    const [row] = await sql<DraftToApprove[]>`
      UPDATE alt_text_suggestion
      SET approve_started_at = now(), text = ${text}
      WHERE id = ${id} AND auth_org_id = ${orgId} AND status = 'draft' AND ${notBeingApproved()}
        AND ${revisionOf()} = ${revision}
      RETURNING instant_product_id, instant_media_id, locale
    `;
    if (!row) return { ok: false, error: STALE_OR_SAVING_ERROR };
    draft = row;
  } catch (e) {
    console.error(`Claiming alt text ${id} for approval failed:`, e);
    return { ok: false, error: "The alt text could not be approved. Try again." };
  }

  // 4. Save it in Instant. On failure the claim is released, so the card can try again at once.
  try {
    if (!(await isMediaOnProduct(draft.instant_product_id, draft.instant_media_id))) {
      // Nothing can be saved on an image that is gone, so the suggestion is removed instead of waiting forever.
      await sql`DELETE FROM alt_text_suggestion WHERE id = ${id} AND auth_org_id = ${orgId} AND status = 'draft'`;
      return { ok: false, error: GONE_ERROR };
    }
    await setMediaAltText(draft.instant_media_id, [draft.locale], text);
  } catch (e) {
    console.error(`Saving alt text ${id} in Instant failed:`, e);
    await releaseClaim(id, orgId);
    return { ok: false, error: "Could not save the alt text in Instant. Try again." };
  }

  // 5. Instant does not put API changes in its Review on its own. The text is already saved, so a failure here is only
  // logged: the merchant can still nominate the image in Instant.
  try {
    await nominateForReview([draft.instant_product_id], [draft.instant_media_id]);
  } catch (e) {
    console.error(`Media ${draft.instant_media_id} has a new alt text, but nominating it for the Review failed:`, e);
  }

  // 6. Record it. If this fails the row is still a draft, so the card says so and keeps Approve: approving again saves
  // the same text once more and records it.
  try {
    await sql`
      UPDATE alt_text_suggestion
      SET status = 'approved', text = ${text}, decided_at = now(), approve_started_at = NULL
      WHERE id = ${id} AND auth_org_id = ${orgId} AND status = 'draft'
    `;
  } catch (e) {
    console.error(`Alt text ${id} is in Instant, but marking it approved failed:`, e);
    await releaseClaim(id, orgId);
    return { ok: false, error: "The alt text is saved in Instant, but the app could not record it. Approve again." };
  }

  // 7. The image has an alt text now, so the product's stored check is out of date. Checked again for the overview.
  recheckProductAfterResponse(orgId, draft.instant_product_id);
  return { ok: true };
}

/** Lets other actions at the draft again after a failed approval. Only logged if it fails: the claim expires anyway. */
async function releaseClaim(id: string, orgId: string): Promise<void> {
  try {
    await sql`
      UPDATE alt_text_suggestion
      SET approve_started_at = NULL
      WHERE id = ${id} AND auth_org_id = ${orgId} AND status = 'draft'
    `;
  } catch (e) {
    console.error(`Releasing the approval claim on alt text ${id} failed:`, e);
  }
}

/** Rejects a draft, if it still has the suggestion the user saw (`revisionFromBrowser`). Nothing is sent to Instant. */
export async function rejectAltTextSuggestion(
  idFromBrowser: string,
  revisionFromBrowser: string,
): Promise<ApprovalResult> {
  const id = String(idFromBrowser);
  const revision = String(revisionFromBrowser);
  if (!isSuggestionId(id) || !isRevision(revision)) return { ok: false, error: "Invalid alt text." };
  const { orgId } = await auth();
  if (!orgId) return { ok: false, error: "Select an organization first." };

  try {
    const rows = await sql`
      UPDATE alt_text_suggestion
      SET status = 'rejected', decided_at = now()
      WHERE id = ${id} AND auth_org_id = ${orgId} AND status = 'draft' AND ${notBeingApproved()}
        AND ${revisionOf()} = ${revision}
      RETURNING id
    `;
    return rows.length > 0
      ? { ok: true }
      : { ok: false, error: STALE_OR_SAVING_ERROR };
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

/** Asks Instant's AI again for a draft's image. The new text replaces the draft's text on the same row only. */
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
      WHERE id = ${id} AND auth_org_id = ${orgId} AND status = 'draft' AND ${notBeingApproved()}
    `;
    if (!row) return { ok: false, error: STALE_OR_SAVING_ERROR };
    draft = row;
    if (!(await isMediaOnProduct(draft.instant_product_id, draft.instant_media_id))) {
      await sql`DELETE FROM alt_text_suggestion WHERE id = ${id} AND auth_org_id = ${orgId} AND status = 'draft'`;
      return { ok: false, error: GONE_ERROR };
    }
  } catch (e) {
    console.error(`Reading alt text ${id} before asking again failed:`, e);
    return { ok: false, error: "Could not get an alt text suggestion. Try again." };
  }
  return replaceAltTextDraft(orgId, id, draft.instant_product_id, draft.instant_media_id);
}
