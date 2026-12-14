/**
 * Writes images to Instant (upload, attach, move, detach, nominate for the Review, alt text and image type) and asks
 * Instant's AI to suggest an image's alt text.
 */

import "server-only";
import { instantFetch } from "./client";
import { getFieldOptions, optionHasLabel } from "./fields";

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

/**
 * Moves a media item in the product's gallery to just before `beforeMediaId`. Instant computes the new rank itself.
 * Throws InstantApiError: 422 if either media is not attached to the product, 404 for a deleted product.
 */
export async function moveProductMedia(productId: string, mediaId: string, beforeMediaId: string): Promise<void> {
  await instantFetch(`/pim/products/${productId}/media/${mediaId}/move`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ before_media_id: beforeMediaId }),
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

/**
 * The parts of GET /pim/media/{media} that this file reads: the catalog's ids for the alt and image type fields, the
 * image type's value, and the locale Instant wrote the filename in. `values` is an empty array when a field has no value.
 */
type InstantMediaFields = {
  data: {
    fields: {
      alt?: { id: string };
      image_type?: { id: string; values: Record<string, unknown> | unknown[] };
      filename?: { values: Record<string, unknown> | unknown[] };
    };
  };
};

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

/** One alt text suggestion from Instant's AI, in one locale. */
export type AltTextSuggestion = { locale: string; text: string };

/**
 * Asks Instant's AI to suggest the media's alt text. Saves nothing (tested 14/12): the text is written only when the
 * user approves it, with setMediaAltText. Instant also generates a description, which the alt text is written from;
 * it is left out here because nobody has reviewed it. Returns an empty array when Instant gives no alt text.
 * Throws InstantNoSubscriptionError when the organization has no Instant plan, or InstantApiError for other refusals.
 */
export async function suggestMediaAltText(mediaId: string): Promise<AltTextSuggestion[]> {
  const answer = await instantFetch<unknown>(`/pim/media/${mediaId}/ai-suggestions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ field_keys: ["alt"] }),
  });
  return altTextSuggestions(answer, mediaId);
}

/** Picks this media's alt text suggestions out of the ai-suggestions answer. Checks every value: it is Instant's data. */
function altTextSuggestions(answer: unknown, mediaId: string): AltTextSuggestion[] {
  const suggestions = isRecord(answer) && isRecord(answer.data) ? answer.data.suggestions : undefined;
  if (!Array.isArray(suggestions)) return [];
  return suggestions.flatMap((suggestion: unknown) => {
    if (!isRecord(suggestion)) return [];
    const { entity_id: entityId, field_key: fieldKey, locale, value } = suggestion;
    if (entityId !== mediaId || fieldKey !== "alt") return [];
    if (typeof locale !== "string" || locale === "" || typeof value !== "string" || value.trim() === "") return [];
    return [{ locale, text: value.trim() }];
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The locales Instant wrote the media's filename in. Instant sets the filename on upload, so a media always has one. */
function filenameLocales(media: InstantMediaFields): string[] {
  const values = media.data.fields.filename?.values;
  return values && !Array.isArray(values) ? Object.keys(values) : [];
}

/**
 * The locales the media's catalog writes text in, read from its filename. A fallback for when the product gives none
 * (it reads them from the product's name, which can be empty). Throws InstantApiError if Instant refuses the request.
 */
export async function getMediaLocales(mediaId: string): Promise<string[]> {
  return filenameLocales(await instantFetch<InstantMediaFields>(`/pim/media/${mediaId}`));
}

/**
 * The option id of the media's "Image type", or null when it has none or the catalog has no such field. The field is
 * a single select: every locale holds the same option id, so the first one is used.
 */
export async function getMediaImageType(mediaId: string): Promise<string | null> {
  const { data } = await instantFetch<InstantMediaFields>(`/pim/media/${mediaId}`);
  const values = data.fields.image_type?.values;
  if (!values || Array.isArray(values)) return null;
  const optionId = Object.values(values).find((value) => typeof value === "string" && value !== "");
  return typeof optionId === "string" ? optionId : null;
}

/** The id of the option whose label, in any locale, is `name`. Option ids differ per catalog, so they are looked up. */
async function findFieldOption(fieldId: string, name: string): Promise<string | null> {
  const match = (await getFieldOptions(fieldId)).find((option) => optionHasLabel(option, name));
  return match?.key ?? null;
}

/**
 * Sets the media's "Image type" in each of `locales`, either to the option named `name` or to an option id taken from
 * another media (an upscale copies its source's). The field is not localized: Instant shows the value in every locale
 * even when it is written in only some (tested 10/12), so the product's locales are enough. A product without a name
 * gives no locales; then the locale Instant wrote the media's filename in is used, so the type does not depend on the
 * name. Throws if no locale is found, the catalog has no image type field or no option with that name, or
 * InstantApiError if Instant refuses the update.
 */
export async function setMediaImageType(
  mediaId: string,
  locales: string[],
  type: { name: string } | { optionId: string },
): Promise<void> {
  const media = await instantFetch<InstantMediaFields>(`/pim/media/${mediaId}`);
  const fieldId = media.data.fields.image_type?.id;
  if (!fieldId) throw new Error(`Media ${mediaId} has no image_type field in its catalog`);

  const writeLocales = locales.length > 0 ? locales : filenameLocales(media);
  if (writeLocales.length === 0) throw new Error(`No locale to write the image type of media ${mediaId} in`);

  let optionId: string | null;
  if ("optionId" in type) {
    optionId = type.optionId;
  } else {
    optionId = await findFieldOption(fieldId, type.name);
    if (!optionId) throw new Error(`The image_type field has no option named "${type.name}"`);
  }

  await instantFetch(`/pim/media/${mediaId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fields: writeLocales.map((locale) => ({ field_id: fieldId, field_key: "image_type", locale, value: optionId })),
    }),
  });
}
