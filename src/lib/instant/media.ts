/**
 * Writes images to Instant: uploads a file to the organization's media library, sets its alt text, attaches it to a
 * product, nominates it for the Review, and detaches it again. Used when a generated image is approved.
 */

import "server-only";
import { instantFetch } from "./client";

/**
 * Uploads `file` to the organization's media library and returns Instant's id for it. The upload only takes the file;
 * the alt text is set afterwards with setMediaAltText. Throws InstantApiError if Instant refuses the file: 422 for a
 * type it does not take or a file over its size limit.
 */
export async function uploadMedia(file: Blob, filename: string): Promise<string> {
  const form = new FormData();
  form.append("file", file, filename);
  const { data } = await instantFetch<{ data: { id: string } }>("/pim/media", { method: "POST", body: form });
  return data.id;
}

/** Attaches an uploaded media item to a product. Throws InstantApiError, e.g. 404 for a deleted product. */
export async function attachMediaToProduct(productId: string, mediaId: string): Promise<void> {
  await instantFetch(`/pim/products/${productId}/media`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ media_id: mediaId }),
  });
}

/** Detaches a media item from a product. The file stays in the media library. */
export async function detachMediaFromProduct(productId: string, mediaId: string): Promise<void> {
  await instantFetch(`/pim/products/${productId}/media/${mediaId}`, { method: "DELETE" });
}

/** The part of POST /pim/nominate's answer that nominateForReview reads. */
type InstantNominateResult = { data: { nominated_count: number } };

/**
 * Puts products and media in Instant's next Review, where the merchant releases them to the shop. Instant does not
 * notice changes made through the API on its own. Changes no values, and nominating something twice is harmless.
 * Returns how many entities Instant nominated: 0 means nothing differs from what is live in the shop.
 * Throws InstantApiError if Instant refuses the request.
 */
export async function nominateForReview(productIds: string[], mediaIds: string[]): Promise<number> {
  const { data } = await instantFetch<InstantNominateResult>("/pim/nominate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ product_ids: productIds, media_ids: mediaIds }),
  });
  return data.nominated_count;
}

/** The part of GET /pim/media/{media} that setMediaAltText reads: the catalog's id for the alt field. */
type InstantMediaFields = { data: { fields: { alt?: { id: string } } } };

/**
 * Sets the media's alt text in each of `locales`. Instant keeps text per locale, and the PATCH needs the catalog's id
 * for the alt field, which only the media itself says, so this is two requests.
 * Throws if the catalog has no alt field, or InstantApiError if Instant refuses the update.
 */
export async function setMediaAltText(mediaId: string, locales: string[], text: string): Promise<void> {
  if (locales.length === 0) throw new Error(`No locale to write the alt text of media ${mediaId} in`);
  const { data } = await instantFetch<InstantMediaFields>(`/pim/media/${mediaId}`);
  const fieldId = data.fields.alt?.id;
  if (!fieldId) throw new Error(`Media ${mediaId} has no alt field in its catalog`);
  await instantFetch(`/pim/media/${mediaId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fields: locales.map((locale) => ({ field_id: fieldId, field_key: "alt", locale, value: text })),
    }),
  });
}
