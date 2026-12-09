'use server';
/**
 * Server actions for the approval card: approve a draft image, reject it, undo a rejection, or generate it again.
 * Every query matches only images of the active Clerk organization. Sending an approved image to Instant is not built
 * yet, so approving only records the decision.
 */

import { auth } from "@clerk/nextjs/server";
import { sql } from "@/lib/db";
import { cropImage } from "@/lib/crop-image";
import { generateAndUploadImage } from "@/lib/generated-image";
import type { GeneratedImageSize } from "@/lib/image-requirements";
import { PHOTOROOM_QUOTA_MESSAGE, PhotoroomQuotaError } from "@/lib/photoroom/client";
import { isImageType } from "@/lib/image-types";
import { downloadProductImage, getInstantMediaUrl } from "@/lib/instant/images";
import { getInstantProduct } from "@/lib/instant/products";
import { getOrganizationSettings } from "@/lib/organization-settings";
import { isCropArea } from "@/lib/source-image";
import { createSignedImageUrls, deleteGeneratedImage, downloadSourceImage } from "@/lib/supabase/storage";
import { UPSCALE_BLOCK_LABELS, upscalePlan } from "@/lib/upscale";

export type ApprovalResult =
  | {
      ok: true;
      /** True when an approved image is in the shop. False while sending to Instant is not built. */
      sentToShop?: boolean;
    }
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

/**
 * Approves a draft image. Only records the decision: sending the image to Instant comes with step 4 of the
 * migration, and needs Instant's confirmation that the app may write to the organization.
 * `shownPathFromBrowser` is the file the user saw (see STALE_IMAGE_ERROR).
 */
export async function approveImage(imageIdFromBrowser: string, shownPathFromBrowser: string): Promise<ApprovalResult> {
  // 1. Validate input from the browser. The path is only compared, so a changed value just matches nothing.
  const imageId = String(imageIdFromBrowser);
  if (!isImageId(imageId)) return { ok: false, error: "Invalid image." };
  const shownPath = String(shownPathFromBrowser);

  try {
    // 2. Who is asking?
    const { orgId } = await auth();
    if (!orgId) return { ok: false, error: "Select an organization first." };

    // 3. One statement checks access and updates. Only a draft matches, so a double click approves once, and the
    // path check makes sure the approved file is the one the user saw.
    const updated = await sql<{ id: string }[]>`
      UPDATE generated_image
      SET status = 'approved'
      WHERE id = ${imageId}
        AND auth_org_id = ${orgId}
        AND status = 'draft'
        AND storage_path = ${shownPath}
      RETURNING id
    `;
    if (updated.length === 0) return { ok: false, error: STALE_IMAGE_ERROR };
  } catch (e) {
    console.error(`Approving image ${imageId} failed:`, e);
    return { ok: false, error: "The image could not be approved. Try again." };
  }

  // No refresh(): the card shows the result itself and stays until the next page load.
  return { ok: true, sentToShop: false };
}

/** Sends an approved image again after a failed send. Kept for the card's Retry button until sending is built. */
export async function retryUpload(imageIdFromBrowser: string): Promise<ApprovalResult> {
  console.warn(`Retry was called for image ${String(imageIdFromBrowser)}, but sending to Instant is not built yet.`);
  return { ok: false, error: "Sending approved images to Instant is not built yet." };
}

/**
 * Rejects a draft image. The file stays in Storage, so the decision can be looked up later.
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

    // 3. One statement checks access and updates, so nothing can change in between.
    const updated = await sql<{ id: string }[]>`
      UPDATE generated_image
      SET status = 'rejected'
      WHERE id = ${imageId}
        AND auth_org_id = ${orgId}
        AND storage_path = ${shownPath}
        AND status = 'draft'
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
};

/**
 * Generates a draft or rejected image again from the same source and type, with the organization's current lifestyle
 * style and visual tone of voice. The new file replaces the old one on the same row, which becomes a draft again; the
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
      SELECT type, instant_product_id, source_image_id, source_storage_path, source_crop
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

  // The product's category is a field in Instant that the app does not read yet, so every type is allowed.
  const categoryId: string | null = null;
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
  }

  // 4. Fetch the source. It is the one saved on the row, so it is not checked against the product again: the
  // product may even be deleted, as long as the file still exists.
  let source: Blob;
  try {
    if (image.source_storage_path) {
      source = await downloadSourceImage(image.source_storage_path);
    } else if (image.source_image_id) {
      // Only the media id is saved, because Instant's links expire. Instant answers 404 for another org's image.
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
  try {
    const settings = await getOrganizationSettings(orgId);
    ({ path: newPath, size } = await generateAndUploadImage({
      source,
      type,
      // The same folder as the first generation: "{org_id}/{product id}".
      folder: `${orgId}/${image.instant_product_id}`,
      categoryId,
      lifestyleStyle: settings.lifestyleStyle,
      visualToneOfVoice: settings.visualToneOfVoice,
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
          width = ${size.width}, height = ${size.height}, file_size = ${size.fileSize}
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
  try {
    const url = (await createSignedImageUrls([newPath])).get(newPath);
    if (!url) throw new Error(`No signed link returned for ${newPath}`);
    return { ok: true, imageUrl: url, storagePath: newPath, generatedAt, size };
  } catch (e) {
    // The image is generated and saved, so this is still a success.
    console.error(`Signing ${newPath} failed:`, e);
    return { ok: true, imageUrl: null, storagePath: newPath, generatedAt, size };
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
