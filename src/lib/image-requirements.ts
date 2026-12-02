/** Applies the image-rules catalog to a product's images. The first image is the main image. */

import { imageRule, type ImageRuleId } from "@/lib/image-rules/catalog";
import type { ProductImage } from "@/lib/shopify/products";

const MAIN_MIN_SIDE = imageRule("main-under-minimum").thresholds!.minSide!;
const EXTRA_MIN_SIDE = imageRule("extra-under-minimum").thresholds!.minSide!;
const MAX_PIXELS = imageRule("main-over-maximum").thresholds!.maxPixels!;

export type ImageIssue = {
  /** The catalog rule behind the issue. Match on this, not on `text`, which may be reworded. */
  ruleId: ImageRuleId;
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

function issueFrom(id: ImageRuleId): ImageIssue {
  const rule = imageRule(id);
  if (rule.severity === "not_checked") {
    throw new Error(`Rule ${id} is not checked on the overview`);
  }
  return { ruleId: id, severity: rule.severity, text: rule.issueText };
}

/**
 * One entry per problem kind, errors first.
 * Size rules skip images with no width or height: Shopify leaves both null when it does not host the file.
 * Alt text is checked on every image, including those without dimensions.
 */
export function imageIssues(images: ProductImage[], options: ImageIssueOptions = {}): ImageIssue[] {
  if (images.length === 0) {
    return [issueFrom("no-image")];
  }

  const errors: ImageIssue[] = [];
  const attention: ImageIssue[] = [];
  const [main, ...extras] = images;

  if (main && hasDimensions(main)) {
    if (shorterThan(main.width, main.height, MAIN_MIN_SIDE)) errors.push(issueFrom("main-under-minimum"));
    if (main.width * main.height > MAX_PIXELS) errors.push(issueFrom("main-over-maximum"));
  }

  let extraBelowMinimum = false;
  let extraAboveMaximum = false;

  for (const image of extras) {
    if (!hasDimensions(image)) continue;
    if (image.width * image.height > MAX_PIXELS) {
      extraAboveMaximum = true;
      continue;
    }
    if (shorterThan(image.width, image.height, EXTRA_MIN_SIDE)) extraBelowMinimum = true;
  }

  if (extraBelowMinimum) attention.push(issueFrom("extra-under-minimum"));
  if (extraAboveMaximum) attention.push(issueFrom("extra-over-maximum"));
  if (images.some(lacksAlt)) attention.push(issueFrom("no-alt-text"));
  if (options.mediaHasNextPage) attention.push(issueFrom("scan-incomplete"));

  return [...errors, ...attention];
}

/**
 * How many of the product's images break a rule on their own: size, pixel count or alt text.
 * Uses the same thresholds as `imageIssues`, and skips the size rules for images with no width or height.
 */
export function imagesWithIssues(images: ProductImage[]): number {
  return images.filter((image, index) => {
    if (lacksAlt(image)) return true;
    if (!hasDimensions(image)) return false;
    const minSide = index === 0 ? MAIN_MIN_SIDE : EXTRA_MIN_SIDE;
    return shorterThan(image.width, image.height, minSide) || image.width * image.height > MAX_PIXELS;
  }).length;
}
