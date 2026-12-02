/**
 * Generates one image with Photoroom, checks a packshot's colour against the source, and saves the file in the
 * "generated-images" bucket. Shared by generating a new image and generating an existing one again.
 */

import "server-only";
import { randomUUID } from "node:crypto";
import { colorDifference } from "@/lib/color-difference";
import type { ImageType } from "@/lib/image-types";
import type { PhotoroomResult } from "@/lib/photoroom/client";
import {
  cutOutProduct,
  generateLifestyleImage,
  generateOnModel,
  generatePackshot,
  productCutoutOptions,
} from "@/lib/photoroom/generate";
import { isLifestyleStyle, type LifestyleSettings } from "@/lib/photoroom/lifestyle-styles";
import { productUrlId } from "@/lib/shopify/products";
import { uploadGeneratedImage } from "@/lib/supabase/storage";

type Generator = (
  image: Blob,
  lifestyle: LifestyleSettings,
  categoryId: string | null,
) => Promise<PhotoroomResult>;

// Only lifestyle images use the lifestyle style, the visual tone of voice and the category (apparel goes on a model).
// Packshots and on-model images must look neutral, whatever the store's style.
const GENERATORS: Record<ImageType, Generator> = {
  packshot: generatePackshot,
  onModel: generateOnModel,
  lifestyleImage: generateLifestyleImage,
};

/** File extension per content type. Matches allowed_mime_types on the "generated-images" bucket. */
const EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/avif": "avif",
};

export type GeneratedImageFile = {
  path: string;
  /** See generated_image.color_difference. Null when not checked. */
  colorDifference: number | null;
};

/**
 * Generates an image of `type` from `source` and uploads it to a new path under the store and product.
 * Returns the path and, for a packshot, how far its colour is from the source. Saves no row: the caller does that,
 * and deletes the file again if it cannot.
 * Throws if Photoroom or the upload fails, or Photoroom returns a file type the bucket does not accept.
 * A failed colour check does not throw: the image is still usable, just unchecked.
 */
export async function generateAndUploadImage({
  source,
  type,
  storeId,
  productId,
  categoryId,
  categoryName,
  lifestyleStyle,
  visualToneOfVoice,
}: {
  source: Blob;
  type: ImageType;
  storeId: string;
  /** Full Shopify ID, e.g. "gid://shopify/Product/8123456789". */
  productId: string;
  /** The product's Shopify category, or null if it has none. */
  categoryId: string | null;
  /** The category's name, e.g. "Sunglasses". Tells the colour check what to cut out of an accessory photo. */
  categoryName: string | null;
  /** As saved on the store. An id the code no longer knows counts as no style. */
  lifestyleStyle: string | null;
  visualToneOfVoice: string | null;
}): Promise<GeneratedImageFile> {
  const style = isLifestyleStyle(lifestyleStyle) ? lifestyleStyle : null;
  // Only packshots are checked: Ghost Mannequin redraws the product, and that is where colours drifted. Lifestyle
  // images of non-apparel keep the source's product pixels, and on-model images add a person to the generated image.
  // The source is cut out while the packshot is generated, so the check adds little waiting time.
  // Both sides are cut out the same way, so a person in the source photo is left out of both (see productCutoutOptions).
  // No options means the product cannot be found reliably (an accessory without a category name), so it is not checked:
  // comparing the wrong object gives a confident but wrong result.
  const cutoutOptions = type === "packshot" ? productCutoutOptions(categoryId, categoryName) : null;
  const [result, sourceCutout] = await Promise.all([
    GENERATORS[type](source, { style, visualToneOfVoice }, categoryId),
    cutoutOptions ? cutOutProduct(source, cutoutOptions).catch(logCheckFailure) : null,
  ]);

  // A content type can carry extra parameters (e.g. "image/png; charset=binary"); only the first part counts.
  const contentType = result.contentType.split(";")[0].trim().toLowerCase();
  const extension = EXTENSIONS[contentType];
  if (!extension) throw new Error(`Photoroom returned an unsupported content type: ${result.contentType}`);

  // The path starts with the store, and the random name means it cannot be guessed. A new name on every run also
  // means a browser or CDN can never show an older file that was cached under the same link.
  const path = `${storeId}/${productUrlId(productId)}/${randomUUID()}.${extension}`;
  const [, difference] = await Promise.all([
    uploadGeneratedImage(path, result.data, contentType),
    sourceCutout && cutoutOptions ? checkColor(sourceCutout.data, result, cutoutOptions) : null,
  ]);
  return { path, colorDifference: difference };
}

/**
 * How far the generated image's product colour is from the source's. Null if the check fails, including when a cutout
 * found no product (e.g. the product could not be told apart from the person), so no warning is shown on a guess.
 */
async function checkColor(
  sourceCutout: Buffer,
  generated: PhotoroomResult,
  cutoutOptions: Record<string, string>,
): Promise<number | null> {
  try {
    const generatedImage = new Blob([new Uint8Array(generated.data)], { type: generated.contentType });
    const generatedCutout = await cutOutProduct(generatedImage, cutoutOptions);
    return await colorDifference(sourceCutout, generatedCutout.data);
  } catch (e) {
    return logCheckFailure(e);
  }
}

function logCheckFailure(e: unknown): null {
  console.error("The colour check failed. The image is saved without it:", e);
  return null;
}
