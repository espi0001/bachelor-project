/**
 * Generates one image with Photoroom and saves the file in the "generated-images" bucket.
 * Shared by generating a new image and generating an existing one again.
 */

import "server-only";
import { randomUUID } from "node:crypto";
import type { ImageType } from "@/lib/image-types";
import type { PhotoroomResult } from "@/lib/photoroom/client";
import { generateLifestyleImage, generatePackshot } from "@/lib/photoroom/generate";
import { productUrlId } from "@/lib/shopify/products";
import { uploadGeneratedImage } from "@/lib/supabase/storage";

type Generator = (image: Blob, visualToneOfVoice: string | null) => Promise<PhotoroomResult>;

// Only lifestyle images use the visual tone of voice. A packshot must look neutral, whatever the store's style.
const GENERATORS: Record<ImageType, Generator> = {
  packshot: generatePackshot,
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
 * Generates an image of `type` from `source` and uploads it to a new path under the store and product.
 * Returns the path. Saves no row: the caller does that, and deletes the file again if it cannot.
 * Throws if Photoroom or the upload fails, or Photoroom returns a file type the bucket does not accept.
 */
export async function generateAndUploadImage({
  source,
  type,
  storeId,
  productId,
  visualToneOfVoice,
}: {
  source: Blob;
  type: ImageType;
  storeId: string;
  /** Full Shopify ID, e.g. "gid://shopify/Product/8123456789". */
  productId: string;
  visualToneOfVoice: string | null;
}): Promise<string> {
  const result = await GENERATORS[type](source, visualToneOfVoice);

  // A content type can carry extra parameters (e.g. "image/png; charset=binary"); only the first part counts.
  const contentType = result.contentType.split(";")[0].trim().toLowerCase();
  const extension = EXTENSIONS[contentType];
  if (!extension) throw new Error(`Photoroom returned an unsupported content type: ${result.contentType}`);

  // The path starts with the store, and the random name means it cannot be guessed. A new name on every run also
  // means a browser or CDN can never show an older file that was cached under the same link.
  const path = `${storeId}/${productUrlId(productId)}/${randomUUID()}.${extension}`;
  await uploadGeneratedImage(path, result.data, contentType);
  return path;
}
