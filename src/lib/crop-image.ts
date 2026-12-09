/**
 * Cuts the part of a source image the user chose in the generate dialog, before it is sent to Photoroom.
 * The original file in the shop or in Storage is not changed.
 */

import "server-only";
import sharp from "sharp";
import type { CropArea } from "@/lib/source-image";

/**
 * The most pixels a source may have before it is cropped. The 10 MB upload limit counts compressed bytes, so a highly
 * compressed file could still decode to a huge image. 50 megapixels still fits a 48 MP phone photo (8064 × 6048).
 */
const MAX_INPUT_PIXELS = 50_000_000;

/**
 * Returns `crop` of `image`. An image with transparency becomes a PNG, so a see-through background survives; anything
 * else a JPEG at quality 95, since a large photo saved as PNG can grow to many MB and the file is sent on to Photoroom.
 * The image is turned upright first (EXIF orientation), because the browser shows phone photos upright and the user
 * drew the frame on that view.
 * Throws if the image cannot be read or has more than MAX_INPUT_PIXELS.
 */
export async function cropImage(image: Blob, crop: CropArea): Promise<Blob> {
  const input = Buffer.from(await image.arrayBuffer());
  // Reads only the header, so nothing is decoded yet. autoOrient is the size once turned upright.
  const metadata = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
  const { width, height } = metadata.autoOrient;
  if (width * height > MAX_INPUT_PIXELS) throw new Error(`Source image too large to crop: ${width} × ${height} px`);

  // Rounded to whole pixels and kept inside the image, so rounding never asks sharp for a pixel that is not there.
  const left = Math.min(Math.round(crop.x * width), width - 1);
  const top = Math.min(Math.round(crop.y * height), height - 1);
  const cropWidth = Math.max(1, Math.min(Math.round(crop.width * width), width - left));
  const cropHeight = Math.max(1, Math.min(Math.round(crop.height * height), height - top));

  // One pipeline: sharp turns the image upright before it cuts (rotate comes first), and encodes once, so there is no
  // decoded copy of the whole image in memory and a JPEG is not compressed twice.
  const extracted = sharp(input, { limitInputPixels: MAX_INPUT_PIXELS })
    .rotate()
    .extract({ left, top, width: cropWidth, height: cropHeight });
  const cropped = await (metadata.hasAlpha ? extracted.png() : extracted.jpeg({ quality: 95 })).toBuffer();
  return new Blob([new Uint8Array(cropped)], { type: metadata.hasAlpha ? "image/png" : "image/jpeg" });
}
