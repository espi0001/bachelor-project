/** Google Merchant Center image rules for the overview. The first image is the main image. */

import type { ProductImage } from "@/lib/shopify/products";

const MIN_SIDE = 100;
const RECOMMENDED_SIDE = 500;
const MAX_PIXELS = 64_000_000;
const BELOW_RECOMMENDED = "Image under 500×500 until 31 January 2027";
const SCAN_INCOMPLETE = "Image scan incomplete (more media not fetched)";

export type ImageIssue = {
  severity: "error" | "attention";
  text: string;
};

export type ImageIssueOptions = {
  mediaHasNextPage?: boolean;
};

function hasDimensions(image: ProductImage): image is ProductImage & { width: number; height: number } {
  return image.width !== null && image.height !== null;
}

function shorterThan(width: number, height: number, side: number): boolean {
  return width < side || height < side;
}

function lacksAlt(image: ProductImage): boolean {
  return image.altText === null || image.altText.trim() === "";
}

/**
 * One entry per problem kind, errors first.
 * Size rules skip images with no width or height: Shopify leaves both null when it does not host the file.
 * Alt text is checked on every image, including those without dimensions.
 */
export function imageIssues(images: ProductImage[], options: ImageIssueOptions = {}): ImageIssue[] {
  if (images.length === 0) {
    return [{ severity: "error", text: "No image" }];
  }

  const errors: ImageIssue[] = [];
  const attention: ImageIssue[] = [];
  const [main, ...extras] = images;

  if (main && hasDimensions(main)) {
    const belowMinimum = shorterThan(main.width, main.height, MIN_SIDE);
    const aboveMaximum = main.width * main.height > MAX_PIXELS;
    if (belowMinimum) errors.push({ severity: "error", text: "Main image under 100×100" });
    if (aboveMaximum) errors.push({ severity: "error", text: "Main image over 64 megapixels" });
    if (!belowMinimum && !aboveMaximum && shorterThan(main.width, main.height, RECOMMENDED_SIDE)) {
      attention.push({ severity: "attention", text: BELOW_RECOMMENDED });
    }
  }

  let extraBelowMinimum = false;
  let extraAboveMaximum = false;
  let belowRecommended = attention.length > 0;

  for (const image of extras) {
    if (!hasDimensions(image)) continue;
    if (image.width * image.height > MAX_PIXELS) {
      extraAboveMaximum = true;
      continue;
    }
    if (shorterThan(image.width, image.height, MIN_SIDE)) extraBelowMinimum = true;
    else if (shorterThan(image.width, image.height, RECOMMENDED_SIDE)) belowRecommended = true;
  }

  if (belowRecommended && attention.length === 0) {
    attention.push({ severity: "attention", text: BELOW_RECOMMENDED });
  }
  if (extraBelowMinimum) {
    attention.push({ severity: "attention", text: "Extra image under 100×100" });
  }
  if (extraAboveMaximum) {
    attention.push({ severity: "attention", text: "Extra image over 64 megapixels" });
  }
  if (images.some(lacksAlt)) {
    attention.push({ severity: "attention", text: "No alt text" });
  }
  if (options.mediaHasNextPage) {
    attention.push({ severity: "attention", text: SCAN_INCOMPLETE });
  }

  return [...errors, ...attention];
}

/** The first issue, then "+ N" for the rest. A single issue has no plus. */
export function issueLabel(issues: ImageIssue[]): string {
  const [first, ...rest] = issues;
  if (!first) return "";
  if (rest.length === 0) return first.text;
  return `${first.text} + ${rest.length}`;
}
