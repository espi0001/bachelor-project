/**
 * Cuts the part of a source image the user chose in the generate dialog, before it is sent to Photoroom.
 * The original file in Shopify or Storage is not changed.
 */

import "server-only";
import sharp from "sharp";
import type { CropArea } from "@/lib/source-image";

/**
 * Returns `crop` of `image`. An image with transparency becomes a PNG, so a see-through background survives; anything
 * else a JPEG at quality 95, since a large photo saved as PNG can grow to many MB and the file is sent on to Photoroom.
 * The image is turned upright first (EXIF orientation), because the browser shows phone photos upright and the user
 * drew the frame on that view.
 * Throws if the image cannot be read.
 */
export async function cropImage(image: Blob, crop: CropArea): Promise<Blob> {
  // Raw pixels between the two steps, so a JPEG is not compressed twice (sharp would re-encode it at quality 80).
  const upright = await sharp(Buffer.from(await image.arrayBuffer()))
    .rotate()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = upright.info;

  // Rounded to whole pixels and kept inside the image, so rounding never asks sharp for a pixel that is not there.
  const left = Math.min(Math.round(crop.x * width), width - 1);
  const top = Math.min(Math.round(crop.y * height), height - 1);
  const cropWidth = Math.max(1, Math.min(Math.round(crop.width * width), width - left));
  const cropHeight = Math.max(1, Math.min(Math.round(crop.height * height), height - top));

  const extracted = sharp(upright.data, { raw: { width, height, channels } }).extract({
    left,
    top,
    width: cropWidth,
    height: cropHeight,
  });
  // 2 channels (grey + alpha) or 4 (colour + alpha) means the image has transparency, whatever its format.
  const hasAlpha = channels === 2 || channels === 4;
  const cropped = await (hasAlpha ? extracted.png() : extracted.jpeg({ quality: 95 })).toBuffer();
  return new Blob([new Uint8Array(cropped)], { type: hasAlpha ? "image/png" : "image/jpeg" });
}
