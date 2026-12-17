'use server';
/**
 * Server actions for the approval card: approve a draft image and upload it to its product in Instant (an upscale
 * replaces its source image), retry a failed upload, reject an image, undo a rejection, or generate the image again.
 * Every query matches only images of the active Clerk organization.
 */

import { auth } from "@clerk/nextjs/server";
import { sql } from "@/lib/db";
import { cropImage } from "@/lib/crop-image";
import { generateAndUploadImage } from "@/lib/generated-image";
import type { GeneratedImageSize } from "@/lib/image-requirements";
import { PHOTOROOM_QUOTA_MESSAGE, PhotoroomQuotaError } from "@/lib/photoroom/client";
import {
  IMAGE_TYPE_ALT_TEXTS,
  imageTypesForCategory,
  instantImageTypeName,
  isApparel,
  isImageType,
  showsModel,
} from "@/lib/image-types";
import { InstantApiError } from "@/lib/instant/client";
import { downloadProductImage, getInstantMediaUrl } from "@/lib/instant/images";
import {
  attachMediaToProduct,
  detachMediaFromProduct,
  getMediaImageType,
  moveProductMedia,
  nominateForReview,
  setMediaAltText,
  setMediaImageType,
  uploadMedia,
} from "@/lib/instant/media";
import {
  getInstantProduct,
  getInstantProductCategory,
  getInstantProductForUpload,
  getProductImages,
} from "@/lib/instant/products";
import { recheckProductAfterResponse } from "@/lib/instant/image-check";
import { getOrganizationSettings } from "@/lib/organization-settings";
import { type LifestyleStyle, toneOfVoiceLabel, usedLifestyleStyle } from "@/lib/photoroom/lifestyle-styles";
import { DEFAULT_MODEL_GENDER, isModelGender } from "@/lib/photoroom/model-genders";
import { isCropArea } from "@/lib/source-image";
import {
  createSignedImageUrls,
  deleteGeneratedImage,
  downloadGeneratedImage,
  downloadSourceImage,
} from "@/lib/supabase/storage";
import { UPSCALE_BLOCK_LABELS, upscalePlan } from "@/lib/upscale";
import { UPLOAD_TIMEOUT } from "./upload-timeout";

export type ApprovalResult =
  | { ok: true }
  | {
      ok: false;
      error: string;
      /** True if the image was approved but is not in the shop, so the card should offer Retry. */
      uploadFailed?: boolean;
    };

export type RegenerateResult =
  | {
      ok: true;
      /** Signed link to the new file. Null if it is saved but no link could be made; the card then says so. */
      imageUrl: string | null;
      /** The new file's path, which the card sends with its next action (see STALE_IMAGE_ERROR). */
      storagePath: string;
      /** When the new file was generated, so the card can update its date. */
      generatedAt: Date;
      /** The new file's size, so the card can check it against the image rules again. */
      size: GeneratedImageSize;
      /** The visual tone of voice the new file was made with, e.g. "Urban". Null for types that use none. */
      toneOfVoice: string | null;
    }
  | { ok: false; error: string };

/**
 * Generate again puts a new file on the same row, so an image ID alone does not say which file the user saw.
 * Approve, Reject and Generate again therefore also send the storage path the card shows, and only act if the row
 * still has it. Otherwise another tab or user could approve a file nobody reviewed. The path is no secret: the signed
 * link the browser already has contains it. Also used when the image was not found or has already been handled, so
 * the message does not reveal whether an ID exists in another organization.
 */
const STALE_IMAGE_ERROR =
  "The image was not found, was generated again, or has already been handled. Reload the page to see it.";

/** IDs are bigint, so only plain numbers are valid. */
function isImageId(value: string): boolean {
  return /^\d+$/.test(value);
}

/** What uploading an image needs to know about it. */
type ImageToUpload = {
  instant_product_id: string;
  type: string;
  storage_path: string;
  /** The Instant media the image was made from. Null when it was made from an uploaded file. */
  source_image_id: string | null;
};

/**
 * Approves a draft image and uploads it to its product in Instant.
 * `shownPathFromBrowser` is the file the user saw (see STALE_IMAGE_ERROR).
 */
export async function approveImage(imageIdFromBrowser: string, shownPathFromBrowser: string): Promise<ApprovalResult> {
  // 1. Validate input from the browser. The path is only compared, so a changed value just matches nothing.
  const imageId = String(imageIdFromBrowser);
  if (!isImageId(imageId)) return { ok: false, error: "Invalid image." };
  const shownPath = String(shownPathFromBrowser);

  // 2. Who is asking?
  const { orgId } = await auth();
  if (!orgId) return { ok: false, error: "Select an organization first." };

  // 3. Approve and mark the upload as started. Only one request can move an image out of 'draft', so a double
  // click or a second tab cannot upload the same image twice. The path check makes sure the file uploaded is the one
  // the user approved.
  let image: ImageToUpload;
  try {
    const [approved] = await sql<ImageToUpload[]>`
      UPDATE generated_image
      SET status = 'approved', upload_started_at = now()
      WHERE id = ${imageId}
        AND auth_org_id = ${orgId}
        AND status = 'draft'
        AND storage_path = ${shownPath}
      RETURNING instant_product_id, type, storage_path, source_image_id
    `;
    if (!approved) return { ok: false, error: STALE_IMAGE_ERROR };
    image = approved;
  } catch (e) {
    console.error(`Approving image ${imageId} failed:`, e);
    return { ok: false, error: "The image could not be approved. Try again." };
  }

  // 4. Upload. From here on the image is approved, whatever happens to the upload.
  // No refresh(): the card shows the result itself and stays until the next page load.
  return uploadToInstant(imageId, orgId, image);
}

/** Uploads an approved image again after a failed upload. */
export async function retryUpload(imageIdFromBrowser: string): Promise<ApprovalResult> {
  // 1. Validate input from the browser.
  const imageId = String(imageIdFromBrowser);
  if (!isImageId(imageId)) return { ok: false, error: "Invalid image." };

  // 2. Who is asking?
  const { orgId } = await auth();
  if (!orgId) return { ok: false, error: "Select an organization first." };

  // 3. Mark the upload as started, if the image is approved, not uploaded, and not being uploaded right now (or that
  // upload crashed). One statement checks and claims, so two retries at once cannot both upload.
  let image: ImageToUpload;
  try {
    const [failed] = await sql<ImageToUpload[]>`
      UPDATE generated_image
      SET upload_started_at = now()
      WHERE id = ${imageId}
        AND auth_org_id = ${orgId}
        AND status = 'approved'
        AND instant_media_id IS NULL
        AND (upload_started_at IS NULL OR upload_started_at < now() - ${UPLOAD_TIMEOUT}::interval)
      RETURNING instant_product_id, type, storage_path, source_image_id
    `;
    if (!failed) {
      return { ok: false, error: "The image was not found, is being uploaded, or has already been uploaded." };
    }
    image = failed;
  } catch (e) {
    console.error(`Starting the retry of image ${imageId} failed:`, e);
    return { ok: false, error: "The upload could not be retried. Try again." };
  }

  // 4. Upload. No refresh(): the card shows the result itself and stays until the next page load.
  return uploadToInstant(imageId, orgId, image);
}

/**
 * Uploads a claimed image, records the result, puts an upscale in its source's place, and nominates the change for
 * the Review. Clears the "upload started" mark if nothing reached Instant.
 */
async function uploadToInstant(imageId: string, orgId: string, image: ImageToUpload): Promise<ApprovalResult> {
  // 1. Upload. If it fails, nothing is attached in Instant, so the image can be retried or rejected straight away.
  const sent = await sendToInstant(imageId, image);
  if (!sent.ok) {
    await releaseUpload(imageId, orgId);
    return sent;
  }

  // 2. Record the upload. If that fails, the new image is detached again.
  const recorded = await recordUpload(imageId, orgId, image, sent.mediaId);
  if (!recorded.ok) return recorded;

  // 3. Only after the upload is recorded: had the source been detached before, a failed save would take both images
  // off the product.
  if (image.type === "upscale" && image.source_image_id) {
    await replaceSourceImage(imageId, image.instant_product_id, sent.mediaId, image.source_image_id);
  }

  // 4. Instant does not put API changes in its Review on its own, so the merchant would never see this image there.
  // Nominated last, so the Review shows the image with its alt text, image type and place in the gallery. Only logged
  // on failure: the image is on the product, and the merchant can still find it in Instant.
  try {
    const nominated = await nominateForReview([image.instant_product_id], [sent.mediaId]);
    if (nominated === 0) console.warn(`Instant nominated nothing for image ${imageId} (media ${sent.mediaId}).`);
  } catch (e) {
    console.error(`Image ${imageId} is on the product as ${sent.mediaId}, but nominating it for the Review failed:`, e);
  }

  // 5. The product has a new image, so its stored check is out of date. Checked again, so the overview counts it.
  recheckProductAfterResponse(orgId, image.instant_product_id);
  return { ok: true };
}

/**
 * Puts an approved upscale where its source image was in the product's gallery and detaches the source, so the
 * product has the larger image instead of both. The source stays in Instant's media library. If the source is no longer
 * on the product (removed in Instant, or already replaced by another upscale), the upscale stays last. Failures are
 * only logged, like the alt text: the upscale is on the product either way, and Retry would upload a second copy.
 */
async function replaceSourceImage(
  imageId: string,
  productId: string,
  mediaId: string,
  sourceMediaId: string,
): Promise<void> {
  try {
    // Checked first, because the move answers 422 both for a missing source and for a bad request.
    const images = await getProductImages(productId);
    if (!images.some((productImage) => productImage.id === sourceMediaId)) {
      console.warn(`The source ${sourceMediaId} of image ${imageId} is no longer on the product, so nothing was replaced.`);
      return;
    }
    await moveProductMedia(productId, mediaId, sourceMediaId);
    await detachMediaFromProduct(productId, sourceMediaId);
  } catch (e) {
    console.error(`Image ${imageId} is on the product as ${mediaId}, but replacing its source ${sourceMediaId} failed:`, e);
  }
}

/** Instant's reason for refusing a file, from the `message` of its 422 body. A plain fallback if the body is not JSON. */
function instantRefusal(body: string): string {
  try {
    const { message } = JSON.parse(body) as { message?: unknown };
    if (typeof message === "string" && message !== "") return message;
  } catch {
    // Not JSON: fall through to the fallback.
  }
  return "Instant takes JPEG, PNG, GIF and WebP images up to its size limit.";
}

/** Uploads the file to the media library, attaches it to the product, and sets its alt text and image type. */
async function sendToInstant(
  imageId: string,
  image: ImageToUpload,
): Promise<{ ok: true; mediaId: string } | Extract<ApprovalResult, { ok: false }>> {
  try {
    // Also checks that the product still exists: Instant answers 404 for a deleted one, or another org's.
    const [product, file] = await Promise.all([
      getInstantProductForUpload(image.instant_product_id),
      downloadGeneratedImage(image.storage_path),
    ]);
    if (!product) return { ok: false, error: "Approved, but the product no longer exists in Instant.", uploadFailed: true };

    const filename = image.storage_path.split("/").at(-1) ?? "generated-image";
    let mediaId: string;
    try {
      mediaId = await uploadMedia(file, filename);
    } catch (e) {
      // Instant decides which files it takes (today up to 10 MB, JPEG, PNG, GIF or WebP), so the app does not check
      // first. A refused file shows Instant's own reason. Size and type are logged, since Instant raises its limit
      // when a real image needs it.
      if (e instanceof InstantApiError && e.status === 422) {
        console.error(`Instant refused image ${imageId} (${file.size} bytes, ${file.type || "unknown type"}):`, e.body);
        const error = `Approved, but Instant refused the file. ${instantRefusal(e.body)}`;
        return { ok: false, error, uploadFailed: true };
      }
      throw e;
    }

    try {
      await attachMediaToProduct(image.instant_product_id, mediaId);
    } catch (e) {
      // The file is in the media library, but not on the product. A retry uploads a new copy; this one is unused.
      console.error(`Media ${mediaId} for image ${imageId} was uploaded, but attaching it failed:`, e);
      throw e;
    }

    // The alt text says the image is AI-generated, so shoppers and screen reader users can tell. Written in the
    // locales of the product's name, since the catalog decides which locales exist. The image is already on the
    // product, so a failure here is only logged: Retry would upload a second copy just to fix the text.
    const typeLabel = isImageType(image.type) ? IMAGE_TYPE_ALT_TEXTS[image.type] : image.type;
    try {
      await setMediaAltText(mediaId, product.locales, `${typeLabel} of ${product.title}. Generated with AI.`);
    } catch (e) {
      console.error(`Image ${imageId} is on the product as ${mediaId}, but setting its alt text failed:`, e);
    }
    await setImageType(imageId, mediaId, image, product);
    return { ok: true, mediaId };
  } catch (e) {
    console.error(`Uploading image ${imageId} to Instant failed:`, e);
    return { ok: false, error: "Approved, but the upload to Instant failed.", uploadFailed: true };
  }
}

/**
 * Sets the media's "Image type" in Instant, so the shop can tell packshots from lifestyle images. An upscale takes its
 * source image's type, and gets none if the source has none or was an uploaded file. Like the alt text, a failure is
 * only logged: the image is already on the product.
 */
async function setImageType(
  imageId: string,
  mediaId: string,
  image: ImageToUpload,
  product: { locales: string[]; categoryId: string | null },
): Promise<void> {
  try {
    if (image.type === "upscale") {
      const optionId = image.source_image_id ? await getMediaImageType(image.source_image_id) : null;
      if (optionId) await setMediaImageType(mediaId, product.locales, { optionId });
      return;
    }
    const name = isImageType(image.type) ? instantImageTypeName(image.type, product.categoryId) : null;
    if (name) await setMediaImageType(mediaId, product.locales, { name });
  } catch (e) {
    console.error(`Image ${imageId} is on the product as ${mediaId}, but setting its image type failed:`, e);
  }
}

/** Saves the media id. If that fails, detaches the image again, so Instant never has one the app does not know. */
async function recordUpload(
  imageId: string,
  orgId: string,
  image: ImageToUpload,
  mediaId: string,
): Promise<ApprovalResult> {
  try {
    const updated = await sql`
      UPDATE generated_image
      SET instant_media_id = ${mediaId}, uploaded_at = now(), upload_started_at = NULL
      WHERE id = ${imageId}
        AND auth_org_id = ${orgId}
    `;
    // Should not happen, since the caller claimed this row. Treated like a failed save rather than ignored.
    if (updated.count === 0) throw new Error(`No row matched image ${imageId} in org ${orgId}`);
    return { ok: true };
  } catch (e) {
    console.error(`Image ${imageId} is in Instant as ${mediaId}, but saving that failed:`, e);
  }

  try {
    await detachMediaFromProduct(image.instant_product_id, mediaId);
  } catch (e) {
    // Now Instant has an image the database does not know about. Keep the "upload started" mark, so Retry and
    // Reject stay blocked until UPLOAD_TIMEOUT has passed, giving someone time to remove it by hand.
    console.error(
      `Could not detach ${mediaId} from ${image.instant_product_id} either. Remove it in Instant before retrying image ${imageId}:`,
      e,
    );
    return {
      ok: false,
      error: "The image is in Instant, but saving that failed. Remove it in Instant before retrying.",
      uploadFailed: true,
    };
  }

  // Back to "approved, not uploaded", which is now true, so it can be retried straight away.
  await releaseUpload(imageId, orgId);
  return {
    ok: false,
    error: "The upload could not be saved, so it was removed from the product again. Try again.",
    uploadFailed: true,
  };
}

/** Clears the "upload started" mark, so the image can be retried or rejected at once. */
async function releaseUpload(imageId: string, orgId: string): Promise<void> {
  try {
    await sql`
      UPDATE generated_image
      SET upload_started_at = NULL
      WHERE id = ${imageId}
        AND auth_org_id = ${orgId}
    `;
  } catch (e) {
    console.error(`Could not clear upload_started_at on image ${imageId}. It can be retried after ${UPLOAD_TIMEOUT}:`, e);
  }
}

/**
 * Rejects a draft image, or an approved image whose upload failed (it is not in Instant, so nothing needs undoing).
 * An image that is being uploaded cannot be rejected: it may be in Instant a few seconds later.
 * The file stays in Storage, so the decision can be looked up later.
 * The image ID comes from the browser, so the update only matches an image of the org.
 * `shownPathFromBrowser` is the file the user saw (see STALE_IMAGE_ERROR).
 */
export async function rejectImage(imageIdFromBrowser: string, shownPathFromBrowser: string): Promise<ApprovalResult> {
  // 1. Validate input from the browser. The path is only compared, so a changed value just matches nothing.
  const imageId = String(imageIdFromBrowser);
  if (!isImageId(imageId)) return { ok: false, error: "Invalid image." };
  const shownPath = String(shownPathFromBrowser);

  try {
    // 2. Who is asking?
    const { orgId } = await auth();
    if (!orgId) return { ok: false, error: "Select an organization first." };

    // 3. One statement checks access and updates, so nothing can change in between. An image that is already in
    // Instant, or being uploaded, cannot be rejected here. A crashed upload's mark is cleared, because only approved
    // images may have one.
    const updated = await sql<{ id: string }[]>`
      UPDATE generated_image
      SET status = 'rejected', upload_started_at = NULL
      WHERE id = ${imageId}
        AND auth_org_id = ${orgId}
        AND storage_path = ${shownPath}
        AND (
          status = 'draft'
          OR (
            status = 'approved'
            AND instant_media_id IS NULL
            AND (upload_started_at IS NULL OR upload_started_at < now() - ${UPLOAD_TIMEOUT}::interval)
          )
        )
      RETURNING id
    `;

    // Wrong ID, another org's image, already handled or generated again: the user gets the same answer for all, so
    // the message does not reveal whether an ID exists in another organization.
    if (updated.length === 0) return { ok: false, error: STALE_IMAGE_ERROR };
  } catch (e) {
    // Details go to the server log only; the user gets a short message.
    console.error(`Rejecting image ${imageId} failed:`, e);
    return { ok: false, error: "The image could not be rejected. Try again." };
  }

  // No refresh(): the card stays with Undo until the next page load.
  return { ok: true };
}

/**
 * Turns a rejected image back into a draft, so it can be approved or rejected again.
 * The image ID comes from the browser, so the update only matches an image of the org.
 */
export async function undoReject(imageIdFromBrowser: string): Promise<ApprovalResult> {
  // 1. Validate input from the browser.
  const imageId = String(imageIdFromBrowser);
  if (!isImageId(imageId)) return { ok: false, error: "Invalid image." };

  try {
    // 2. Who is asking?
    const { orgId } = await auth();
    if (!orgId) return { ok: false, error: "Select an organization first." };

    // 3. One statement checks access and updates. Only a rejected image matches, so a double click is harmless.
    const updated = await sql<{ id: string }[]>`
      UPDATE generated_image
      SET status = 'draft'
      WHERE id = ${imageId}
        AND auth_org_id = ${orgId}
        AND status = 'rejected'
      RETURNING id
    `;

    // Same answer for a wrong ID, another org's image or one that is not rejected, so no ID is revealed.
    if (updated.length === 0) {
      return { ok: false, error: "The image was not found or is no longer rejected." };
    }
  } catch (e) {
    console.error(`Undoing the rejection of image ${imageId} failed:`, e);
    return { ok: false, error: "The rejection could not be undone. Try again." };
  }

  return { ok: true };
}

/** What generating an image again needs to know about it. */
type ImageToRegenerate = {
  type: string;
  instant_product_id: string;
  /** The Instant media id of a source from the product. */
  source_image_id: string | null;
  source_storage_path: string | null;
  /** The part of the source the image was made from, or null for the whole image. Written by generateImage. */
  source_crop: unknown;
  /** The style the image was made with: a style id, or '' for none. Null if not recorded, e.g. made before it was. */
  lifestyle_style: string | null;
  /** The model the image shows: 'female' or 'male'. Null if it shows none, or was made before it was recorded. */
  model_gender: string | null;
};

/**
 * Generates a draft or rejected image again from the same source, type and lifestyle style (the organization's current
 * style if the row has none recorded) and model, with the organization's current own details. The new file replaces the old one on the same row, which becomes a draft again; the
 * old file is deleted. If generating fails, the row and its file are left as they were. The image ID comes from the
 * browser, so every query only matches an image of the org.
 * `shownPathFromBrowser` is the file the user saw (see STALE_IMAGE_ERROR).
 */
export async function regenerateImage(
  imageIdFromBrowser: string,
  shownPathFromBrowser: string,
): Promise<RegenerateResult> {
  // 1. Validate input from the browser. The path is only compared, so a changed value just matches nothing.
  const imageId = String(imageIdFromBrowser);
  if (!isImageId(imageId)) return { ok: false, error: "Invalid image." };
  const shownPath = String(shownPathFromBrowser);

  // 2. Who is asking?
  const { orgId } = await auth();
  if (!orgId) return { ok: false, error: "Select an organization first." };

  // 3. Read what to generate. Only a draft or rejected image: an approved one may be on its way to the shop.
  let image: ImageToRegenerate;
  try {
    const [row] = await sql<ImageToRegenerate[]>`
      SELECT type, instant_product_id, source_image_id, source_storage_path, source_crop, lifestyle_style, model_gender
      FROM generated_image
      WHERE id = ${imageId}
        AND auth_org_id = ${orgId}
        AND status IN ('draft', 'rejected')
        AND storage_path = ${shownPath}
    `;
    // Checked here too, so a stale card does not spend a Photoroom generation that step 6 would throw away.
    if (!row) return { ok: false, error: STALE_IMAGE_ERROR };
    image = row;
  } catch (e) {
    console.error(`Reading image ${imageId} to generate it again failed:`, e);
    return { ok: false, error: "The image could not be generated again. Try again." };
  }
  // The type column is checked in the app, not the database, so a type that was removed cannot be generated.
  const type = image.type;
  if (!isImageType(type)) return { ok: false, error: "This image type can no longer be generated." };

  // Read from Instant now, since the category may have changed. Packshots and upscales fit every category, so they
  // skip the call. A deleted product has no category, so its lifestyle image is made without a model.
  let categoryId: string | null = null;
  let sourceSize: { width: number | null; height: number | null } | undefined;
  if (type === "upscale") {
    // The row does not store the source's size, so it is read from Instant. The image may have been deleted there.
    try {
      const product = image.source_image_id ? await getInstantProduct(image.instant_product_id) : null;
      const productImage = product?.images.find((i) => i.id === image.source_image_id);
      if (!productImage) return { ok: false, error: "The original image is no longer available." };
      const plan = upscalePlan(productImage.width, productImage.height);
      if (!plan.ok) {
        return {
          ok: false,
          error: `This image can no longer be upscaled: ${UPSCALE_BLOCK_LABELS[plan.block].toLowerCase()}.`,
        };
      }
      sourceSize = productImage;
    } catch (e) {
      console.error(`Reading the source size for image ${imageId} failed:`, e);
      return { ok: false, error: "The image could not be generated again. Try again." };
    }
  } else if (type !== "packshot") {
    try {
      const product = await getInstantProductCategory(image.instant_product_id);
      if (product && !imageTypesForCategory(product.categoryId).includes(type)) {
        return { ok: false, error: "This image type no longer fits the product's category." };
      }
      categoryId = product?.categoryId ?? null;
    } catch (e) {
      console.error(`Reading the category for image ${imageId} failed:`, e);
      return { ok: false, error: "The image could not be generated again. Try again." };
    }
  }

  // 4. Fetch the source. It is the one saved on the row, so it is not checked against the product again: the
  // product may even be deleted, as long as the file still exists.
  let source: Blob;
  try {
    if (image.source_storage_path) {
      source = await downloadSourceImage(image.source_storage_path);
    } else if (image.source_image_id) {
      // Only the media id is saved, because some of Instant's links expire. Instant answers 404 for another org's image.
      const url = await getInstantMediaUrl(image.source_image_id);
      if (!url) throw new Error(`Instant has no media ${image.source_image_id}`);
      source = await downloadProductImage(url);
    } else {
      throw new Error("The row has no source"); // generated_image_one_source_check rules this out.
    }
    // The same part of the source as the first time. Checked again, since the column has no constraint on its shape.
    if (image.source_crop !== null) {
      if (!isCropArea(image.source_crop)) throw new Error("The row has an invalid source_crop");
      source = await cropImage(source, image.source_crop);
    }
  } catch (e) {
    console.error(`Fetching the source of image ${imageId} failed:`, e);
    return { ok: false, error: "The original image is no longer available." };
  }

  // 5. Generate and save the new file next to the old one.
  let newPath: string;
  let size: GeneratedImageSize;
  // Recorded on the row again, since the own details may have changed and an older row may have had no style recorded.
  const isLifestyle = type === "lifestyleImage";
  let usedStyle: LifestyleStyle | "" = "";
  let usedOwnDetails = false;
  // The same person as the first time. A row from before the choice existed was made with Photoroom's own default
  // model, not a fixed preset, so it now gets the default woman and the person can change once.
  const modelGender = isModelGender(image.model_gender) ? image.model_gender : DEFAULT_MODEL_GENDER;
  const hasModel = showsModel(type, isApparel(categoryId));
  try {
    const settings = await getOrganizationSettings(orgId);
    usedStyle = usedLifestyleStyle(image.lifestyle_style, settings.lifestyleStyle);
    usedOwnDetails = Boolean(settings.visualToneOfVoice?.trim());
    ({ path: newPath, size } = await generateAndUploadImage({
      source,
      type,
      // The same folder as the first generation: "{org_id}/{product id}".
      folder: `${orgId}/${image.instant_product_id}`,
      categoryId,
      lifestyleStyle: usedStyle || null,
      visualToneOfVoice: settings.visualToneOfVoice,
      modelGender,
      sourceSize,
    }));
  } catch (e) {
    console.error(`Generating image ${imageId} again failed:`, e);
    if (e instanceof PhotoroomQuotaError) return { ok: false, error: PHOTOROOM_QUOTA_MESSAGE };
    return { ok: false, error: "The image could not be generated again. Try again." };
  }

  // 6. Point the row at the new file, if it is still a draft or rejected and still has the file the user saw: it may
  // have been approved or generated again in another tab while Photoroom worked. Postgres checks the WHERE again on
  // the locked row, so of two runs at once only the first matches; the second deletes its own file and stops.
  let generatedAt: Date;
  try {
    const [swapped] = await sql<{ generated_at: Date }[]>`
      UPDATE generated_image
      SET storage_path = ${newPath}, status = 'draft', generated_at = now(),
          width = ${size.width}, height = ${size.height}, file_size = ${size.fileSize},
          lifestyle_style = ${isLifestyle ? usedStyle : null}, used_own_details = ${isLifestyle ? usedOwnDetails : null},
          model_gender = ${hasModel ? modelGender : null}
      WHERE id = ${imageId}
        AND auth_org_id = ${orgId}
        AND status IN ('draft', 'rejected')
        AND storage_path = ${shownPath}
      RETURNING generated_at
    `;
    if (!swapped) {
      await deleteOrphan(newPath);
      return { ok: false, error: STALE_IMAGE_ERROR };
    }
    generatedAt = swapped.generated_at;
  } catch (e) {
    console.error(`Saving the new file of image ${imageId} failed:`, e);
    await deleteOrphan(newPath);
    return { ok: false, error: "The image could not be generated again. Try again." };
  }

  // 7. Nothing points at the file the user saw any more.
  await deleteOrphan(shownPath);

  // 8. A signed link lets the card show the new file from the private bucket.
  const toneOfVoice = isLifestyle ? toneOfVoiceLabel(usedStyle, usedOwnDetails) : null;
  try {
    const url = (await createSignedImageUrls([newPath])).get(newPath);
    if (!url) throw new Error(`No signed link returned for ${newPath}`);
    return { ok: true, imageUrl: url, storagePath: newPath, generatedAt, size, toneOfVoice };
  } catch (e) {
    // The image is generated and saved, so this is still a success.
    console.error(`Signing ${newPath} failed:`, e);
    return { ok: true, imageUrl: null, storagePath: newPath, generatedAt, size, toneOfVoice };
  }
}

/** Deletes a file no row points at. If that fails, it is only logged: the user's action has already succeeded or failed. */
async function deleteOrphan(path: string): Promise<void> {
  try {
    await deleteGeneratedImage(path);
  } catch (e) {
    console.error(`Could not delete ${path}. No row points at it, so it can be removed by hand:`, e);
  }
}
