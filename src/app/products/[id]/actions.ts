'use server';
/**
 * Server actions for the product page: upload a source image, generate or upscale an image, choose the main image, get
 * an AI alt text suggestion and save it in Instant once approved, and check the main image for overlays with Ollama.
 */

import { randomUUID } from "node:crypto";
import { auth } from "@clerk/nextjs/server";
import { sql } from "@/lib/db";
import { cropImage } from "@/lib/crop-image";
import { generateAndUploadImage } from "@/lib/generated-image";
import { mainImageCandidates, type GeneratedImageSize } from "@/lib/image-requirements";
import { PHOTOROOM_QUOTA_MESSAGE, PhotoroomQuotaError } from "@/lib/photoroom/client";
import { imageTypesForCategory, isImageType, type ImageType } from "@/lib/image-types";
import { downloadProductImage } from "@/lib/instant/images";
import { InstantApiError, InstantNoSubscriptionError } from "@/lib/instant/client";
import {
  getInstantProduct,
  getInstantProductForUpload,
  getProductImages,
  getProductMediaIds,
} from "@/lib/instant/products";
import {
  getMediaLocales,
  moveProductMedia,
  nominateForReview,
  setMediaAltText,
  suggestMediaAltText,
  type AltTextSuggestion,
} from "@/lib/instant/media";
import { isInstantProductId } from "@/lib/instant/product-id";
import { checkImageOverlays, ollamaModel, OllamaUnavailableError, type OverlayResult } from "@/lib/ollama/client";
import { saveOverlayCheck } from "@/lib/ollama/stored-checks";
import { getOrganizationSettings } from "@/lib/organization-settings";
import { isLifestyleStyle, toneOfVoiceLabel, usedLifestyleStyle } from "@/lib/photoroom/lifestyle-styles";
import {
  isSourceImageChoice,
  isSourceImageContentType,
  SOURCE_IMAGE_EXTENSIONS,
  SOURCE_IMAGE_MAX_BYTES,
  type CropArea,
  type SourceImageChoice,
} from "@/lib/source-image";
import {
  createSignedImageUrls,
  createSignedSourceImageUrls,
  createSourceImageUploadUrl,
  deleteGeneratedImage,
  downloadSourceImage,
} from "@/lib/supabase/storage";
import { UPSCALE_BLOCK_LABELS, upscalePlan } from "@/lib/upscale";

export type GenerateImageResult =
  | {
      ok: true;
      /** The new generated_image row, so the dialog can approve or reject it. */
      imageId: string;
      /** Signed link to the generated file. */
      imageUrl: string;
      /** Where the file is in Storage. The card sends it with Approve, Reject and Generate again. */
      storagePath: string;
      /** The source image it was generated from, shown next to it for comparison. */
      sourceImageUrl: string;
      /** The part of the source the AI got, or null for the whole image. The card shows only that part. */
      sourceCrop: CropArea | null;
      /** The file's size, which the card checks against the image rules. */
      size: GeneratedImageSize;
      /** The visual tone of voice it was made with, e.g. "Urban". Null for types that use none. */
      toneOfVoice: string | null;
    }
  | {
      ok: false;
      error: string;
      /** True when the draft was saved and only its preview link failed: it still waits on the approval page. */
      saved?: boolean;
    };

export type SourceImageUploadResult =
  | {
      ok: true;
      /** Where the file goes in the "source-images" bucket. Sent back to generateImage as the source. */
      path: string;
      /** The browser PUTs the file to this link. */
      uploadUrl: string;
    }
  | { ok: false; error: string };

/**
 * The folder for an Instant product's files in both buckets: "{org_id}/{product id}". The organization comes from
 * auth(), so a file can never land in (or later be read from) another organization's folder.
 */
function productFolder(orgId: string, productId: string): string {
  return `${orgId}/${productId}`;
}

/**
 * Creates a link the browser uploads a source image from the user's device to. The server picks the path, under the
 * org's own folder, so a file can never land in another organization's folder.
 */
export async function createSourceImageUpload(
  productIdFromBrowser: string,
  contentTypeFromBrowser: string,
  sizeFromBrowser: number,
): Promise<SourceImageUploadResult> {
  // The browser checks these too, but anyone can call a server action directly. The bucket checks them again on upload.
  const productId = String(productIdFromBrowser);
  if (!isInstantProductId(productId)) return { ok: false, error: "Invalid product." };
  if (!isSourceImageContentType(contentTypeFromBrowser)) {
    return { ok: false, error: "Choose a JPG, PNG or WebP image." };
  }
  if (typeof sizeFromBrowser !== "number" || !(sizeFromBrowser > 0) || sizeFromBrowser > SOURCE_IMAGE_MAX_BYTES) {
    return { ok: false, error: "The image must be 10 MB or smaller." };
  }

  try {
    const { orgId } = await auth();
    if (!orgId) return { ok: false, error: "Select an organization first." };

    // No Instant lookup here, to keep the upload quick: the path is inside this org's folder either way,
    // and generateImage checks that the product exists before it uses the file.
    const extension = SOURCE_IMAGE_EXTENSIONS[contentTypeFromBrowser];
    const path = `${productFolder(orgId, productId)}/${randomUUID()}.${extension}`;
    const uploadUrl = await createSourceImageUploadUrl(path);
    return { ok: true, path, uploadUrl };
  } catch (e) {
    console.error(`Creating a source image upload for ${productId} failed:`, e);
    return { ok: false, error: "The image could not be uploaded. Try again." };
  }
}

/**
 * Generates one image and saves it. The browser only sends which product, which type and which source image.
 * The server checks access and resolves the source itself (a product image must be one of the product's images in
 * Instant, an upload must be in this org's folder for this product), because anything sent from the browser can be
 * changed. With a crop, only that part of the source is sent to Photoroom. Upscale only takes a whole product image
 * that upscalePlan allows.
 * `lifestyleStyleFromBrowser` is a style the user picked for this run only: a style id, or "" for no style. Left out,
 * the organization's saved style is used. Its own details always come from the saved settings. A lifestyle image's row
 * records the style and whether own details were used, for the approval card and "Generate again".
 */
export async function generateImage(
  productIdFromBrowser: string,
  type: ImageType,
  sourceFromBrowser: SourceImageChoice,
  lifestyleStyleFromBrowser?: string,
): Promise<GenerateImageResult> {
  // 1. Validate input from the browser.
  if (!isImageType(type)) return { ok: false, error: "Unknown image type." };
  const productId = String(productIdFromBrowser);
  if (!isInstantProductId(productId)) return { ok: false, error: "Invalid product." };
  if (!isSourceImageChoice(sourceFromBrowser)) return { ok: false, error: "Source image not found." };
  // The browser can send any value, so only a known style id or "" (no style) is accepted.
  if (
    lifestyleStyleFromBrowser !== undefined &&
    lifestyleStyleFromBrowser !== "" &&
    !isLifestyleStyle(lifestyleStyleFromBrowser)
  ) {
    return { ok: false, error: "Choose one of the styles." };
  }

  let path: string;
  let size: GeneratedImageSize;
  let imageId: string;
  let sourceImageUrl: string;
  let sourceCrop: CropArea | null;
  let toneOfVoice: string | null = null;
  try {
    // 2. Who is asking? Instant reads the same organization from the session token.
    const { orgId } = await auth();
    if (!orgId) return { ok: false, error: "Select an organization first." };

    // 3. The product must exist in this org's Instant catalog, and the source must belong to it. The settings are read
    // now, so a change in Settings applies to the next image without reloading the page.
    const [product, settings] = await Promise.all([getInstantProduct(productId), getOrganizationSettings(orgId)]);
    if (!product) return { ok: false, error: "The product was not found in Instant." };

    // The size comes from Instant, not the browser, so it can be trusted to pick the passes.
    let sourceSize: { width: number | null; height: number | null } | undefined;
    if (type === "upscale") {
      if (sourceFromBrowser.kind !== "product-image") {
        return { ok: false, error: "Only images from the product can be upscaled." };
      }
      // The plan below is made from the whole image's size.
      if (sourceFromBrowser.crop) return { ok: false, error: "An image with a focus area cannot be upscaled." };
      const image = product.images.find((i) => i.id === sourceFromBrowser.imageId);
      if (!image) return { ok: false, error: "Source image not found." };
      const plan = upscalePlan(image.width, image.height);
      if (!plan.ok) {
        return { ok: false, error: `This image cannot be upscaled: ${UPSCALE_BLOCK_LABELS[plan.block].toLowerCase()}.` };
      }
      sourceSize = image;
    } else if (!imageTypesForCategory(product.categoryId).includes(type)) {
      // The category comes from the server, not the browser. It may also have changed since the page was loaded.
      return { ok: false, error: "This image type does not fit the product's category. Reload the page." };
    }

    const folder = productFolder(orgId, product.id);
    const source = await resolveSource(sourceFromBrowser, folder, product);
    if (!source) return { ok: false, error: "Source image not found." };
    sourceImageUrl = source.previewUrl;

    // 4. Generate and save the file. Only the cropped part goes to Photoroom; the row keeps the whole source and the crop.
    // Copied field by field, so nothing else the browser put in the object ends up in the database.
    const crop: CropArea | null = sourceFromBrowser.crop
      ? {
          x: sourceFromBrowser.crop.x,
          y: sourceFromBrowser.crop.y,
          width: sourceFromBrowser.crop.width,
          height: sourceFromBrowser.crop.height,
        }
      : null;
    sourceCrop = crop;
    // Only lifestyle images use a style. Recorded on the row, so the approval card can show it and "Generate again"
    // uses the same one; other types record nothing (null).
    const isLifestyle = type === "lifestyleImage";
    const usedStyle = usedLifestyleStyle(lifestyleStyleFromBrowser, settings.lifestyleStyle);
    const usedOwnDetails = Boolean(settings.visualToneOfVoice?.trim());
    if (isLifestyle) toneOfVoice = toneOfVoiceLabel(usedStyle, usedOwnDetails);
    ({ path, size } = await generateAndUploadImage({
      source: crop ? await cropImage(source.photoroomImage, crop) : source.photoroomImage,
      type,
      folder,
      categoryId: product.categoryId,
      lifestyleStyle: usedStyle || null,
      visualToneOfVoice: settings.visualToneOfVoice,
      sourceSize,
    }));

    // 5. Save the row. If that fails, delete the file again so no file is left without a row.
    try {
      const [row] = await sql<{ id: string }[]>`
        INSERT INTO generated_image
          (auth_org_id, instant_product_id, type, source_image_id, source_storage_path, source_crop, storage_path,
           width, height, file_size, lifestyle_style, used_own_details)
        VALUES
          (${orgId}, ${product.id}, ${type}, ${source.mediaId}, ${source.storagePath}, ${crop ? sql.json(crop) : null},
           ${path}, ${size.width}, ${size.height}, ${size.fileSize}, ${isLifestyle ? usedStyle : null},
           ${isLifestyle ? usedOwnDetails : null})
        RETURNING id
      `;
      imageId = row.id;
    } catch (insertError) {
      try {
        await deleteGeneratedImage(path);
      } catch (deleteError) {
        console.error(`Could not delete ${path} after the insert failed. The file has no row:`, deleteError);
      }
      throw insertError;
    }
  } catch (e) {
    // Details go to the server log only; the user gets a short message.
    console.error(`Generating ${type} for ${productId} failed:`, e);
    if (e instanceof PhotoroomQuotaError) return { ok: false, error: PHOTOROOM_QUOTA_MESSAGE };
    return { ok: false, error: "The image could not be generated. Try again." };
  }

  // 6. The image is saved. A signed link lets the browser show it from the private bucket.
  try {
    const url = (await createSignedImageUrls([path])).get(path);
    if (!url) throw new Error(`No signed link returned for ${path}`);
    return { ok: true, imageId, imageUrl: url, storagePath: path, sourceImageUrl, sourceCrop, size, toneOfVoice };
  } catch (e) {
    console.error(`Signing ${path} failed:`, e);
    return { ok: false, error: "The image was saved, but its preview could not be loaded.", saved: true };
  }
}

type ResolvedSource = {
  /** The source file, held in memory for this request only, sent to Photoroom. */
  photoroomImage: Blob;
  /** The link the dialog shows the source with, next to the generated image. */
  previewUrl: string;
  /** Saved in generated_image: the Instant media id for a product image, the storage path for an upload. */
  mediaId: string | null;
  storagePath: string | null;
};

/** The shape of every path createSourceImageUpload makes: "{org_id}/{product uuid}/{uuid}.{ext}". */
const SOURCE_PATH_PATTERN = /^org_[A-Za-z0-9]+\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/;

/** Turns the browser's choice into links the server trusts. Returns null if the source does not belong to the product. */
async function resolveSource(
  choice: SourceImageChoice,
  folder: string,
  product: { images: { id: string; url: string }[] },
): Promise<ResolvedSource | null> {
  if (choice.kind === "product-image") {
    // Only the media id comes from the browser; the URL comes from Instant. It may be a link that expires, so it is
    // never saved.
    const image = product.images.find((i) => i.id === choice.imageId);
    if (!image) return null;
    return {
      photoroomImage: await downloadProductImage(image.url),
      previewUrl: image.url,
      mediaId: image.id,
      storagePath: null,
    };
  }

  // The folder is worked out here from auth() and the product, so a path into another org's folder is refused.
  // The pattern also rules out tricks like "..".
  const path = choice.path;
  if (!SOURCE_PATH_PATTERN.test(path) || !path.startsWith(`${folder}/`)) return null;

  // Signing also checks that the file exists: a missing file gets no link.
  const previewUrl = (await createSignedSourceImageUrls([path])).get(path);
  if (!previewUrl) return null;

  return {
    photoroomImage: await downloadSourceImage(path),
    previewUrl,
    mediaId: null,
    storagePath: path,
  };
}

/**
 * Moves an image before the product's first image in Instant and checks that it ended up first. Returns an error
 * message when another change kept it from the front, or null when it is first.
 */
async function moveToFront(productId: string, imageId: string, firstImageId: string): Promise<string | null> {
  // Instant has no lock on the order. Another tab may have moved an image first, so the first image read before can
  // be stale and the move can land behind the new first image. Check the result and move once more against the fresh
  // first image, so the last choice wins instead of reporting a success that did not happen.
  let firstId = firstImageId;
  for (let attempt = 0; attempt < 2; attempt++) {
    await moveProductMedia(productId, imageId, firstId);
    const [first] = await getProductImages(productId);
    if (!first || first.id === imageId) return null;
    firstId = first.id;
  }
  return "The main image was changed somewhere else at the same time. Reload and try again.";
}

export type ChooseMainImageResult = { ok: true } | { ok: false; error: string };

/**
 * Makes one of the product's images its main image in Instant by moving it before the current main image, then puts
 * the product in Instant's next Review, so the merchant can release the new order to the shop. Only an image whose
 * Image type says it shows the product alone can be chosen, checked against Instant rather than the browser.
 */
export async function chooseMainImage(
  productIdFromBrowser: string,
  imageIdFromBrowser: string,
): Promise<ChooseMainImageResult> {
  const productId = String(productIdFromBrowser);
  const imageId = String(imageIdFromBrowser);
  if (!isInstantProductId(productId)) return { ok: false, error: "Invalid product." };

  try {
    // Instant reads the same organization from the session token, so it only finds this org's product.
    const { orgId } = await auth();
    if (!orgId) return { ok: false, error: "Select an organization first." };

    const product = await getInstantProduct(productId);
    if (!product) return { ok: false, error: "The product was not found in Instant." };
    if (!product.images.some((image) => image.id === imageId)) {
      return { ok: false, error: "The image is no longer on the product." };
    }
    const currentMain = product.images[0];
    // Already first, e.g. chosen in another tab or moved by an earlier try that failed after the move: nothing to
    // move, but the nomination below still runs, so the new order is not left out of Instant's Review.
    if (currentMain.id !== imageId) {
      if (!mainImageCandidates(product.images).some((image) => image.id === imageId)) {
        return { ok: false, error: "Only a packshot or studio on-model image can be the main image." };
      }
      const conflict = await moveToFront(productId, imageId, currentMain.id);
      if (conflict) return { ok: false, error: conflict };
    }
  } catch (e) {
    console.error(`Making image ${imageId} the main image of ${productId} failed:`, e);
    return { ok: false, error: "Could not change the main image in Instant. Try again." };
  }

  // Instant does not put API changes in its Review on its own. The order is already changed in Instant, so a failure
  // here is only logged: the merchant can still nominate the product in Instant.
  try {
    await nominateForReview([productId], [imageId]);
  } catch (e) {
    console.error(`Product ${productId} has a new main image, but nominating it for the Review failed:`, e);
  }
  return { ok: true };
}

/** Instant's hard limit on the alt field (from the field's instructions in Instant). */
const ALT_TEXT_MAX_LENGTH = 512;

const NO_SUBSCRIPTION_MESSAGE = "Your Instant plan doesn't include AI suggestions. Check your plan in Instant.";

/**
 * True when the image is on the product in this organization's Instant catalog. Instant reads the organization from
 * the session token, so another organization's product is not found. False for a deleted product.
 */
async function isImageOnProduct(productId: string, mediaId: string): Promise<boolean> {
  try {
    // Only the ids: the dialog asks once per image, so the full gallery with its image types would be read N times.
    return (await getProductMediaIds(productId)).includes(mediaId);
  } catch (e) {
    if (e instanceof InstantApiError && e.status === 404) return false;
    throw e;
  }
}

export type SuggestAltTextResult = { ok: true; suggestions: AltTextSuggestion[] } | { ok: false; error: string };

/**
 * Asks Instant's AI for an alt text for one of the product's images. Saves nothing: the user approves the text first,
 * with approveAltText. The ids come from the browser, so the image is checked against the product in Instant.
 */
export async function suggestAltText(
  productIdFromBrowser: string,
  mediaIdFromBrowser: string,
): Promise<SuggestAltTextResult> {
  const productId = String(productIdFromBrowser);
  const mediaId = String(mediaIdFromBrowser);
  // Both go into an Instant API path, so only UUIDs are let through. Media ids have the same shape as product ids.
  if (!isInstantProductId(productId) || !isInstantProductId(mediaId)) return { ok: false, error: "Invalid image." };

  try {
    const { orgId } = await auth();
    if (!orgId) return { ok: false, error: "Select an organization first." };
    if (!(await isImageOnProduct(productId, mediaId))) {
      return { ok: false, error: "The image is no longer on the product." };
    }

    const suggestions = await suggestMediaAltText(mediaId);
    if (suggestions.length === 0) return { ok: false, error: "Instant had no alt text for this image. Try again." };
    return { ok: true, suggestions };
  } catch (e) {
    console.error(`Suggesting alt text for media ${mediaId} on ${productId} failed:`, e);
    if (e instanceof InstantNoSubscriptionError) return { ok: false, error: NO_SUBSCRIPTION_MESSAGE };
    return { ok: false, error: "Could not get an alt text suggestion. Try again." };
  }
}

export type ApproveAltTextResult = { ok: true } | { ok: false; error: string };

/**
 * Saves an approved alt text on one of the product's images in Instant and puts it in Instant's next Review, where the
 * merchant releases it to the shop. `localeFromBrowser` is the locale of the suggestion the user reviewed; the text is
 * saved in that locale only, so another language's alt text is never overwritten with it. The locale must be one
 * Instant gives for the product's name or the media's filename, so the browser cannot write into a locale the catalog
 * does not have. The filename counts too because a product without a name has no name locales.
 */
export async function approveAltText(
  productIdFromBrowser: string,
  mediaIdFromBrowser: string,
  textFromBrowser: string,
  localeFromBrowser: string,
): Promise<ApproveAltTextResult> {
  const productId = String(productIdFromBrowser);
  const mediaId = String(mediaIdFromBrowser);
  if (!isInstantProductId(productId) || !isInstantProductId(mediaId)) return { ok: false, error: "Invalid image." };
  const text = String(textFromBrowser).trim();
  if (text === "") return { ok: false, error: "Write an alt text first." };
  if (text.length > ALT_TEXT_MAX_LENGTH) {
    return { ok: false, error: `The alt text must be at most ${ALT_TEXT_MAX_LENGTH} characters.` };
  }
  const locale = String(localeFromBrowser);

  try {
    const { orgId } = await auth();
    if (!orgId) return { ok: false, error: "Select an organization first." };

    const [product, isOnProduct] = await Promise.all([
      getInstantProductForUpload(productId),
      isImageOnProduct(productId, mediaId),
    ]);
    if (!product || !isOnProduct) return { ok: false, error: "The image is no longer on the product." };
    // Read only after the check above, so the media id is known to be this product's before it is used.
    const catalogLocales = new Set([...product.locales, ...(await getMediaLocales(mediaId))]);
    if (!catalogLocales.has(locale)) return { ok: false, error: "The product has no language to save the alt text in." };

    await setMediaAltText(mediaId, [locale], text);
  } catch (e) {
    console.error(`Saving the alt text of media ${mediaId} on ${productId} failed:`, e);
    return { ok: false, error: "Could not save the alt text in Instant. Try again." };
  }

  // Instant does not put API changes in its Review on its own. The text is already saved, so a failure here is only
  // logged: the merchant can still nominate the image in Instant.
  try {
    await nominateForReview([productId], [mediaId]);
  } catch (e) {
    console.error(`Media ${mediaId} has a new alt text, but nominating it for the Review failed:`, e);
  }
  return { ok: true };
}

export type CheckMainImageOverlaysResult = { ok: true; result: OverlayResult } | { ok: false; error: string };

/**
 * Asks the local Ollama model whether the product's main image has promotional text, a watermark or an added logo, and
 * saves the answer, so the overview shows it too. Only the product id comes from the browser; the image is the first
 * one Instant has for the product.
 */
export async function checkMainImageOverlays(productIdFromBrowser: string): Promise<CheckMainImageOverlaysResult> {
  const productId = String(productIdFromBrowser);
  if (!isInstantProductId(productId)) return { ok: false, error: "Invalid product." };

  try {
    const { orgId } = await auth();
    if (!orgId) return { ok: false, error: "Select an organization first." };

    const [main] = await getProductImages(productId);
    if (!main?.url) return { ok: false, error: "The product has no main image." };
    const result = await checkImageOverlays(await downloadProductImage(main.url));
    await saveOverlayCheck(orgId, main.id, result, ollamaModel());
    return { ok: true, result };
  } catch (e) {
    console.error(`Checking the main image of ${productId} for overlays failed:`, e);
    if (e instanceof OllamaUnavailableError) {
      return { ok: false, error: "Ollama could not check the image. Start it with `ollama serve` and download the model with `ollama pull qwen2.5vl:7b`." };
    }
    if (e instanceof InstantApiError && e.status === 404) return { ok: false, error: "The product no longer exists." };
    return { ok: false, error: "Could not check the image. Try again." };
  }
}
