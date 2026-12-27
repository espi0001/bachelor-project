/**
 * Finds product images that are only one flat color, such as a color swatch uploaded as a variant image, which
 * Google disapproves. Runs when an image check is saved, since it has to download the image.
 */

import "server-only";
import sharp from "sharp";
import { downloadProductImage } from "@/lib/instant/images";

/**
 * Shrinking first averages out JPEG noise and keeps the work small. 32 × 32 is enough: a product in the image still
 * spreads the colors far more than a flat swatch does.
 */
const SAMPLE_SIDE = 32;

/** Width asked from Shopify's CDN, so the check downloads a few KB instead of a file of up to 16 MB. */
const CDN_PREVIEW_WIDTH = 64;

/**
 * Highest standard deviation (0–255) a color channel may have for the image to count as one color. A flat swatch
 * saved as JPEG lands around 0–1; a product on a plain background lands far above. A guess, to be tuned on real shops.
 */
const MAX_CHANNEL_STDEV = 3;

/**
 * Per image. A 64 px preview arrives in well under a second, so a download this slow is stuck, and waiting the usual
 * 30 seconds would hold up the whole sync batch.
 */
const DOWNLOAD_TIMEOUT_MS = 10_000;

/** Google rejects images over 64 megapixels anyway, so a larger file is not decoded. */
const MAX_INPUT_PIXELS = 70_000_000;

/** Shopify's CDN resizes on request. A signed Instant (R2) link would break if the query changed, so it is left alone. */
function previewUrl(url: string): string {
  const parsed = new URL(url);
  if (parsed.hostname !== "cdn.shopify.com") return url;
  parsed.searchParams.set("width", String(CDN_PREVIEW_WIDTH));
  return parsed.toString();
}

/** Standard deviation of every `channels`-th byte of `pixels`, starting at `offset`. */
function channelStdev(pixels: Buffer, channels: number, offset: number): number {
  let sum = 0;
  let sumOfSquares = 0;
  let count = 0;
  for (let i = offset; i < pixels.length; i += channels) {
    sum += pixels[i];
    sumOfSquares += pixels[i] * pixels[i];
    count++;
  }
  const mean = sum / count;
  return Math.sqrt(Math.max(0, sumOfSquares / count - mean * mean));
}

/** True when every color channel of the image, laid on `background`, barely varies. */
async function isOneColorOn(input: Buffer, background: string): Promise<boolean> {
  // Measured on the raw output, not with sharp's stats(): stats() reads the input image and ignores flatten and resize.
  const { data, info } = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS })
    .flatten({ background })
    .resize(SAMPLE_SIDE, SAMPLE_SIDE, { fit: "fill" })
    .raw()
    .toBuffer({ resolveWithObject: true });
  for (let channel = 0; channel < info.channels; channel++) {
    if (channelStdev(data, info.channels, channel) > MAX_CHANNEL_STDEV) return false;
  }
  return true;
}

/**
 * True when the image is one color on both a white and a black background. One background is not enough: a white
 * product cut out on a transparent background is all white on white, but its shape shows on black. Throws if sharp
 * cannot read the image.
 */
export async function isSingleColorImage(image: Blob): Promise<boolean> {
  const input = Buffer.from(await image.arrayBuffer());
  return (await isOneColorOn(input, "#ffffff")) && (await isOneColorOn(input, "#000000"));
}

/**
 * Downloads the image and checks whether it is one color. Null when it could not be downloaded or read, or when
 * `deadline` has passed, so the rule shows Not checked for it instead of passing it, and the next sync tries again.
 */
export async function checkSingleColor(url: string, deadline: AbortSignal): Promise<boolean | null> {
  if (!url || deadline.aborted) return null;
  try {
    const image = await downloadProductImage(previewUrl(url), { signal: deadline, timeoutMs: DOWNLOAD_TIMEOUT_MS });
    return await isSingleColorImage(image);
  } catch (e) {
    // After the deadline every unfinished download fails at once; one line per image would only be noise.
    if (!deadline.aborted) console.error("Checking the image for a single color failed:", e);
    return null;
  }
}
