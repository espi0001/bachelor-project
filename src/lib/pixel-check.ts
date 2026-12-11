/**
 * The pixel check: downloads a small copy of each image and measures what the product data cannot say (one flat
 * colour, a border, how much of the image the product fills). Run by the sync and by the product page.
 */

import "server-only";
import sharp from "sharp";
import { downloadProductImage } from "@/lib/instant/images";
import type { PixelFacts, ProductImage } from "@/lib/product";

/** The checks run on a copy this size. At 256 px a 4 px border on a 1000 px image was missed (test 11/12). */
const CHECK_SIZE = 512;
// Instant accepts uploads up to 10 MB and Google up to 16 MB, so anything larger is not a product image.
const MAX_DOWNLOAD_BYTES = 20_000_000;
// sharp's own default, written out because the input comes from outside.
const MAX_INPUT_PIXELS = 268_402_689;

// A pixel differs from another when one of R, G or B differs by more than this. Chosen in the test 11/12: high enough
// to ignore JPEG noise and soft shadows, low enough to find a grey border on white.
const SAME_COLOR_TOLERANCE = 12;
const PRODUCT_TOLERANCE = 24;
/** How much the colour must change further in for a flat outer band to count as a border. */
const BORDER_STEP = 40;
const BORDER_BAND = 2;
/**
 * Framing is only measured when at least this share of the edge is the background colour. In a scene (a bar, a room)
 * the edge has many colours, and the whole image would count as product. Test 11/12: scenes 0.21–0.38, packshots 1.0,
 * a packshot cropped so the product touches the edges 0.66.
 */
const MIN_PLAIN_EDGE = 0.5;

/**
 * Raise this when the measurements change, so facts saved by an older version are measured again instead of kept.
 * 2: framing is skipped on images without a plain background. 3: hasPlainBackground is saved.
 */
export const PIXEL_CHECK_VERSION = 3;

/** True when there are pixel facts and the current version of the check measured them. */
export function isCurrentPixels(pixels: PixelFacts | null | undefined): pixels is PixelFacts {
  return pixels?.version === PIXEL_CHECK_VERSION;
}

type Pixels = { data: Buffer; size: number };
type Rgb = [number, number, number];

/**
 * A square copy on white. Transparent parts become white, which is assumed to be how Google shows them. Stretching to
 * a square does not change the shares measured below, since width is measured against width and height against height.
 */
async function toPixels(input: Buffer): Promise<Pixels> {
  const { data } = await sharp(input, { limitInputPixels: MAX_INPUT_PIXELS })
    .rotate()
    .flatten({ background: "#ffffff" })
    .resize(CHECK_SIZE, CHECK_SIZE, { fit: "fill" })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return { data, size: CHECK_SIZE };
}

function pixel({ data, size }: Pixels, x: number, y: number): Rgb {
  const i = (y * size + x) * 3;
  return [data[i], data[i + 1], data[i + 2]];
}

function difference(a: Rgb, b: Rgb): number {
  return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
}

/** Every pixel of the square ring `inset` pixels in from the edge. */
function ring(pixels: Pixels, inset: number): Rgb[] {
  const last = pixels.size - 1 - inset;
  const result: Rgb[] = [];
  for (let x = inset; x <= last; x++) result.push(pixel(pixels, x, inset), pixel(pixels, x, last));
  for (let y = inset + 1; y < last; y++) result.push(pixel(pixels, inset, y), pixel(pixels, last, y));
  return result;
}

/** The ring's median colour: the background, as long as the product does not fill most of the ring. */
function ringColor(pixels: Pixels, inset: number): Rgb {
  const values = ring(pixels, inset);
  const median = (channel: number) => values.map((value) => value[channel]).sort((a, b) => a - b)[values.length >> 1];
  return [median(0), median(1), median(2)];
}

/** The largest standard deviation of R, G or B. Close to 0 for an image of one flat colour. */
function colorSpread({ data, size }: Pixels): number {
  const count = size * size;
  let widest = 0;
  for (let channel = 0; channel < 3; channel++) {
    let sum = 0;
    let squares = 0;
    for (let i = 0; i < count; i++) {
      const value = data[i * 3 + channel];
      sum += value;
      squares += value * value;
    }
    const mean = sum / count;
    widest = Math.max(widest, Math.sqrt(Math.max(0, squares / count - mean * mean)));
  }
  return widest;
}

/**
 * How many pixels in the border is, or 0 when there is none. A border is an outer band of one colour on all four
 * sides, with a different colour 3–7% further in. Rule of thumb: a white border on a white packshot looks like empty
 * space around the product, so it is not found.
 */
function borderWidth(pixels: Pixels): number {
  const outer = ringColor(pixels, 0);
  for (let inset = 0; inset < BORDER_BAND; inset++) {
    if (ring(pixels, inset).some((value) => difference(value, outer) > SAME_COLOR_TOLERANCE)) return 0;
  }
  const insets = [0.03, 0.05, 0.07].map((share) => Math.round(pixels.size * share));
  if (!insets.some((inset) => difference(ringColor(pixels, inset), outer) > BORDER_STEP)) return 0;

  let width = BORDER_BAND;
  while (width < pixels.size / 4 && difference(ringColor(pixels, width), outer) <= SAME_COLOR_TOLERANCE) width++;
  // Scaling down blurs the border's inner edge into a ring of mixed colour. Skip it, or framing reads that ring as the
  // background and the whole inside as product.
  return width + BORDER_BAND;
}

/** True when most of the ring `inset` pixels in has the background colour: a plain background, not a scene. */
function hasPlainEdge(pixels: Pixels, inset: number, background: Rgb): boolean {
  const edge = ring(pixels, inset);
  const plain = edge.filter((value) => difference(value, background) <= PRODUCT_TOLERANCE).length;
  return plain / edge.length >= MIN_PLAIN_EDGE;
}

/**
 * How much of the image the product fills, inside a border of `border` pixels: the product's width as a share of the
 * image's width, or its height as a share of the image's height, whichever is larger. That is the side that limits
 * how large the product can be shown (as for the packshots the app generates, BA-203). Measured on the square copy,
 * where each share is the same as in the original. Null when no pixel differs from the background.
 */
function productShare(pixels: Pixels, border: number, background: Rgb): number | null {
  const first = border;
  const last = pixels.size - 1 - border;
  let left = last + 1;
  let right = -1;
  let top = last + 1;
  let bottom = -1;
  for (let y = first; y <= last; y++) {
    for (let x = first; x <= last; x++) {
      if (difference(pixel(pixels, x, y), background) <= PRODUCT_TOLERANCE) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) return null;
  const side = last - first + 1;
  return Math.max(right - left + 1, bottom - top + 1) / side;
}

/** Host and path only: the query of an image in Instant's storage is a signature that must not end up in logs. */
function describeUrl(imageUrl: string): string {
  try {
    const url = new URL(imageUrl);
    return `${url.hostname}${url.pathname}`;
  } catch {
    return "an invalid URL";
  }
}

/**
 * The pixel facts of one image, or null when it could not be downloaded or read. Never throws: an image on a host
 * Instant does not use is logged and skipped too.
 */
async function checkPixels(imageUrl: string): Promise<PixelFacts | null> {
  try {
    const image = await downloadProductImage(imageUrl, { maxWidth: CHECK_SIZE });
    if (image.size > MAX_DOWNLOAD_BYTES) throw new Error(`Image is too large to check (${image.size} bytes)`);
    const pixels = await toPixels(Buffer.from(await image.arrayBuffer()));
    const border = borderWidth(pixels);
    const background = ringColor(pixels, border);
    const hasPlainBackground = hasPlainEdge(pixels, border, background);
    return {
      version: PIXEL_CHECK_VERSION,
      colorSpread: colorSpread(pixels),
      hasBorder: border > 0,
      hasPlainBackground,
      // In a scene every pixel differs from the "background", so the whole image would count as product.
      productShare: hasPlainBackground ? productShare(pixels, border, background) : null,
    };
  } catch (e) {
    console.error(`Pixel check of ${describeUrl(imageUrl)} failed:`, e);
    return null;
  }
}

/**
 * The images with their pixel facts. An image that already has current facts keeps them, so it is not downloaded
 * again.
 */
export async function withPixelChecks(images: ProductImage[]): Promise<ProductImage[]> {
  return Promise.all(
    images.map(async (image) =>
      isCurrentPixels(image.pixels) ? image : { ...image, pixels: await checkPixels(image.url) },
    ),
  );
}
