'use server';
/**
 * Server actions for the generate and upscale dialogs: create an upload link for a source image from the user's device,
 * and generate or upscale one image from a source image and save it in Supabase Storage with a row in generated_image.
 */

import { randomUUID } from "node:crypto";
import { auth } from "@clerk/nextjs/server";
import { sql } from "@/lib/db";
import { cropImage } from "@/lib/crop-image";
import { generateAndUploadImage } from "@/lib/generated-image";
import type { GeneratedImageSize } from "@/lib/image-requirements";
import { PHOTOROOM_QUOTA_MESSAGE, PhotoroomQuotaError } from "@/lib/photoroom/client";
import { imageTypesForCategory, isImageType, type ImageType } from "@/lib/image-types";
import { downloadShopifyImage } from "@/lib/shopify/images";
import { getProduct, productIdFromUrl, productUrlId } from "@/lib/shopify/products";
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
    }
  | { ok: false; error: string };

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
 * Creates a link the browser uploads a source image from the user's device to. The server picks the path, under the
 * org's own store, so a file can never land in (or later be read from) another store's folder.
 */
export async function createSourceImageUpload(
  productUrlIdFromBrowser: string,
  contentTypeFromBrowser: string,
  sizeFromBrowser: number,
): Promise<SourceImageUploadResult> {
  // The browser checks these too, but anyone can call a server action directly. The bucket checks them again on upload.
  const productId = productIdFromUrl(String(productUrlIdFromBrowser));
  if (!productId) return { ok: false, error: "Invalid product." };
  if (!isSourceImageContentType(contentTypeFromBrowser)) {
    return { ok: false, error: "Choose a JPG, PNG or WebP image." };
  }
  if (typeof sizeFromBrowser !== "number" || !(sizeFromBrowser > 0) || sizeFromBrowser > SOURCE_IMAGE_MAX_BYTES) {
    return { ok: false, error: "The image must be 10 MB or smaller." };
  }

  try {
    const { orgId } = await auth();
    if (!orgId) return { ok: false, error: "Select an organization first." };

    const [store] = await sql<{ id: string }[]>`
      SELECT id FROM store WHERE auth_org_id = ${orgId} LIMIT 1
    `;
    if (!store) return { ok: false, error: "No store connected." };

    // No Shopify lookup here, to keep the upload quick: the path is inside this org's store either way,
    // and generateImage checks that the product exists before it uses the file.
    const extension = SOURCE_IMAGE_EXTENSIONS[contentTypeFromBrowser];
    const path = `${store.id}/${productUrlId(productId)}/${randomUUID()}.${extension}`;
    const uploadUrl = await createSourceImageUploadUrl(path);
    return { ok: true, path, uploadUrl };
  } catch (e) {
    console.error(`Creating a source image upload for ${productId} failed:`, e);
    return { ok: false, error: "The image could not be uploaded. Try again." };
  }
}

/**
 * Generates one image and saves it. The browser only sends which product, which type and which source image.
 * The server checks access and resolves the source itself (a Shopify image must be one of the product's images,
 * an upload must be in this store's folder for this product), because anything sent from the browser can be changed.
 * With a crop, only that part of the source is sent to Photoroom. Upscale only takes a whole Shopify image that
 * upscalePlan allows.
 */
export async function generateImage(
  productUrlIdFromBrowser: string,
  type: ImageType,
  sourceFromBrowser: SourceImageChoice,
): Promise<GenerateImageResult> {
  // 1. Validate input from the browser.
  if (!isImageType(type)) return { ok: false, error: "Unknown image type." };
  const productId = productIdFromUrl(String(productUrlIdFromBrowser));
  if (!productId) return { ok: false, error: "Invalid product." };
  if (!isSourceImageChoice(sourceFromBrowser)) return { ok: false, error: "Source image not found." };

  let path: string;
  let size: GeneratedImageSize;
  let imageId: string;
  let sourceImageUrl: string;
  let sourceCrop: CropArea | null;
  try {
    // 2. Who is asking, and which store do they own?
    const { orgId } = await auth();
    if (!orgId) return { ok: false, error: "Select an organization first." };

    const [store] = await sql<
      { id: string; shopify_domain: string; lifestyle_style: string | null; visual_tone_of_voice: string | null }[]
    >`
      SELECT id, shopify_domain, lifestyle_style, visual_tone_of_voice FROM store WHERE auth_org_id = ${orgId} LIMIT 1
    `;
    if (!store) return { ok: false, error: "No store connected." };

    // 3. The product must exist in this org's store, and the source must belong to it.
    const product = await getProduct(store.shopify_domain, productId);
    if (!product) return { ok: false, error: "The product was not found in your store." };

    // The size comes from Shopify, not the browser, so it can be trusted to pick the passes.
    let sourceSize: { width: number | null; height: number | null } | undefined;
    if (type === "upscale") {
      if (sourceFromBrowser.kind !== "shopify") return { ok: false, error: "Only images from Shopify can be upscaled." };
      // The plan below is made from the whole image's size.
      if (sourceFromBrowser.crop) return { ok: false, error: "A cropped image cannot be upscaled." };
      const image = product.images.find((i) => i.id === sourceFromBrowser.imageId);
      if (!image) return { ok: false, error: "Source image not found." };
      const plan = upscalePlan(image.width, image.height);
      if (!plan.ok) {
        return { ok: false, error: `This image cannot be upscaled: ${UPSCALE_BLOCK_LABELS[plan.block].toLowerCase()}.` };
      }
      sourceSize = image;
    } else if (!imageTypesForCategory(product.categoryId).includes(type)) {
      // The category comes from Shopify, not the browser. It may also have changed since the page was loaded.
      return { ok: false, error: "This image type does not fit the product's category. Reload the page." };
    }

    const source = await resolveSource(sourceFromBrowser, store.id, product);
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
    ({ path, size } = await generateAndUploadImage({
      source: crop ? await cropImage(source.photoroomImage, crop) : source.photoroomImage,
      type,
      storeId: store.id,
      productId: product.id,
      categoryId: product.categoryId,
      lifestyleStyle: store.lifestyle_style,
      visualToneOfVoice: store.visual_tone_of_voice,
      sourceSize,
    }));

    // 5. Save the row. If that fails, delete the file again so no file is left without a row.
    try {
      const [row] = await sql<{ id: string }[]>`
        INSERT INTO generated_image
          (store_id, shopify_product_id, type, source_image_id, source_image_url, source_storage_path, source_crop,
           storage_path, width, height, file_size)
        VALUES
          (${store.id}, ${product.id}, ${type}, ${source.shopifyImageId}, ${source.shopifyImageUrl},
           ${source.storagePath}, ${crop ? sql.json(crop) : null}, ${path}, ${size.width}, ${size.height}, ${size.fileSize})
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
    return { ok: true, imageId, imageUrl: url, storagePath: path, sourceImageUrl, sourceCrop, size };
  } catch (e) {
    console.error(`Signing ${path} failed:`, e);
    return { ok: false, error: "The image was saved, but its preview could not be loaded." };
  }
}

type ResolvedSource = {
  /** The source file, held in memory for this request only, sent to Photoroom. */
  photoroomImage: Blob;
  /** The link the dialog shows the source with, next to the generated image. */
  previewUrl: string;
  /** Saved in generated_image: the Shopify columns for a Shopify source, the storage path for an upload. */
  shopifyImageId: string | null;
  shopifyImageUrl: string | null;
  storagePath: string | null;
};

/** The shape of every path createSourceImageUpload makes: "{store_id}/{product number}/{uuid}.{ext}". */
const SOURCE_PATH_PATTERN = /^\d+\/\d+\/[0-9a-f-]{36}\.(jpg|png|webp)$/;

/** Turns the browser's choice into links the server trusts. Returns null if the source does not belong to the product. */
async function resolveSource(
  choice: SourceImageChoice,
  storeId: string,
  product: { id: string; images: { id: string; url: string }[] },
): Promise<ResolvedSource | null> {
  if (choice.kind === "shopify") {
    // Only the ID comes from the browser; the URL comes from Shopify.
    const image = product.images.find((i) => i.id === choice.imageId);
    if (!image) return null;
    return {
      photoroomImage: await downloadShopifyImage(image.url),
      previewUrl: image.url,
      shopifyImageId: image.id,
      shopifyImageUrl: image.url,
      storagePath: null,
    };
  }

  // The folder is worked out here from auth() and Shopify, so a path into another store's folder is refused.
  // The pattern also rules out tricks like "..".
  const path = choice.path;
  if (!SOURCE_PATH_PATTERN.test(path) || !path.startsWith(`${storeId}/${productUrlId(product.id)}/`)) return null;

  // Signing also checks that the file exists: a missing file gets no link.
  const previewUrl = (await createSignedSourceImageUrls([path])).get(path);
  if (!previewUrl) return null;

  return {
    photoroomImage: await downloadSourceImage(path),
    previewUrl,
    shopifyImageId: null,
    shopifyImageUrl: null,
    storagePath: path,
  };
}
