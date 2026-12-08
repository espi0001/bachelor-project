/**
 * Cuts the part of a source image the user chose in the generate dialog, before it is sent to Photoroom.
 * The original file in Shopify or Storage is not changed.
 */

import "server-only";
import sharp from "sharp";
import type { CropArea } from "@/lib/source-image";

/**
 * Returns `crop` of `image` as a PNG, which loses nothing more than the cut itself.
 * The image is turned upright first (EXIF orientation), because the browser shows phone photos upright and the user
 * drew the frame on that view.
 * Throws if the image cannot be read.
 */
export async function cropImage(image: Blob, crop: CropArea): Promise<Blob> {
  const upright = await sharp(Buffer.from(await image.arrayBuffer()))
    .rotate()
    .toBuffer({ resolveWithObject: true });
  const { width, height } = upright.info;

  // Rounded to whole pixels and kept inside the image, so rounding never asks sharp for a pixel that is not there.
  const left = Math.min(Math.round(crop.x * width), width - 1);
  const top = Math.min(Math.round(crop.y * height), height - 1);
  const cropWidth = Math.max(1, Math.min(Math.round(crop.width * width), width - left));
  const cropHeight = Math.max(1, Math.min(Math.round(crop.height * height), height - top));

  const cropped = await sharp(upright.data)
    .extract({ left, top, width: cropWidth, height: cropHeight })
    .png()
    .toBuffer();
  return new Blob([new Uint8Array(cropped)], { type: "image/png" });
}
