/**
 * Generates one image with Photoroom and saves the file in the "generated-images" bucket.
 * Shared by generating a new image and generating an existing one again.
 */

import "server-only";
import { randomUUID } from "node:crypto";
import type { ImageType } from "@/lib/image-types";
import type { PhotoroomResult } from "@/lib/photoroom/client";
import { generateLifestyleImage, generateOnModel, generatePackshot } from "@/lib/photoroom/generate";
import { isLifestyleStyle, type LifestyleSettings } from "@/lib/photoroom/lifestyle-styles";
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

/**
 * Generates an image of `type` from `source` and uploads it to a new path in `folder`.
 * Returns the path. Saves no row: the caller does that, and deletes the file again if it cannot.
 * Throws if Photoroom or the upload fails, or Photoroom returns a file type the bucket does not accept.
 */
export async function generateAndUploadImage({
  source,
  type,
  folder,
  categoryId,
  lifestyleStyle,
  visualToneOfVoice,
}: {
  source: Blob;
  type: ImageType;
  /**
   * "{owner}/{product}": the store and Shopify product number for a Shopify product, or the organization and
   * Instant product id for an Instant product. The caller works it out on the server, never from the browser.
   */
  folder: string;
  /** The product's Shopify category, or null if it has none. */
  categoryId: string | null;
  /** As saved on the store. An id the code no longer knows counts as no style. */
  lifestyleStyle: string | null;
  visualToneOfVoice: string | null;
}): Promise<string> {
  const style = isLifestyleStyle(lifestyleStyle) ? lifestyleStyle : null;
  const result = await GENERATORS[type](source, { style, visualToneOfVoice }, categoryId);

  // A content type can carry extra parameters (e.g. "image/png; charset=binary"); only the first part counts.
  const contentType = result.contentType.split(";")[0].trim().toLowerCase();
  const extension = EXTENSIONS[contentType];
  if (!extension) throw new Error(`Photoroom returned an unsupported content type: ${result.contentType}`);

  // The path starts with the owner, and the random name means it cannot be guessed. A new name on every run also
  // means a browser or CDN can never show an older file that was cached under the same link.
  const path = `${folder}/${randomUUID()}.${extension}`;
  await uploadGeneratedImage(path, result.data, contentType);
  return path;
}
