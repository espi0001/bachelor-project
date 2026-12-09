/**
 * Writes images to Instant: uploads a file to the organization's media library, sets its alt text, attaches it to a
 * product, and detaches it again. Used when a generated image is approved.
 */

import "server-only";
import { instantFetch } from "./client";

/** The file types POST /pim/media takes, the same as Shopify takes for a product image. */
const INSTANT_MEDIA_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];

/** POST /pim/media refuses larger files with 422. */
export const INSTANT_MEDIA_MAX_BYTES = 10 * 1024 * 1024;

/** Why Instant would refuse a file, or null if it takes it. Checked first, so the user gets a clear message. */
export function instantMediaProblem(file: Blob): string | null {
  if (!INSTANT_MEDIA_TYPES.includes(file.type)) return "Instant only takes JPEG, PNG, GIF and WebP images.";
  if (file.size > INSTANT_MEDIA_MAX_BYTES) return "The image is larger than the 10 MB Instant takes.";
  return null;
}

/**
 * Uploads `file` to the organization's media library and returns Instant's id for it. The upload only takes the file;
 * the alt text is set afterwards with setMediaAltText. Throws InstantApiError if Instant refuses the file.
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
