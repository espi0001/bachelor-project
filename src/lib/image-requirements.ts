/** Applies the image-rules catalog to a product's images. The first image is the main image. */

import { imageRule, type ImageRuleId } from "@/lib/image-rules/catalog";
import type { ProductImage } from "@/lib/shopify/products";

const MAIN_MIN_SIDE = imageRule("main-under-minimum").thresholds!.minSide!;
const EXTRA_MIN_SIDE = imageRule("extra-under-minimum").thresholds!.minSide!;
const MAX_PIXELS = imageRule("main-over-maximum").thresholds!.maxPixels!;
const MAX_FILE_BYTES = imageRule("main-over-file-size").thresholds!.maxBytes!;
const MAX_EXTRA_IMAGES = imageRule("too-many-extra-images").thresholds!.maxCount!;

export type ImageIssue = {
  /** The catalog rule behind the issue. Match on this, not on `text`, which may be reworded. */
  ruleId: ImageRuleId;
  severity: "error" | "attention";
  text: string;
};

/** A generated file's size, saved on generated_image when it is generated. */
export type GeneratedImageSize = {
  /** Pixels. */
  width: number;
  height: number;
  /** Bytes. */
  fileSize: number;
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

/** False when Shopify gave no file size, so the file-size rules skip the image instead of passing it. */
function isOverFileSize(image: ProductImage): boolean {
  return image.fileSize !== null && image.fileSize > MAX_FILE_BYTES;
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
  if (main && isOverFileSize(main)) attention.push(issueFrom("main-over-file-size"));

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
  if (extras.some(isOverFileSize)) attention.push(issueFrom("extra-over-file-size"));
  if (extras.length > MAX_EXTRA_IMAGES) attention.push(issueFrom("too-many-extra-images"));
  if (images.some(lacksAlt)) attention.push(issueFrom("no-alt-text"));
  if (options.mediaHasNextPage) attention.push(issueFrom("scan-incomplete"));

  return [...errors, ...attention];
}

/**
 * The rules one image breaks on its own, errors first. `position` is the image's index; 0 is the main image.
 * Uses the same thresholds as `imageIssues`, and skips the size rules when the image has no width or height.
 */
export function issuesForImage(image: ProductImage, position: number): ImageIssue[] {
  const issues: ImageIssue[] = [];
  const isMain = position === 0;

  if (hasDimensions(image)) {
    const isOverMaximum = image.width * image.height > MAX_PIXELS;
    if (isMain) {
      if (shorterThan(image.width, image.height, MAIN_MIN_SIDE)) issues.push(issueFrom("main-under-minimum"));
      if (isOverMaximum) issues.push(issueFrom("main-over-maximum"));
    } else if (isOverMaximum) {
      // Same as `imageIssues`: an extra image over the maximum is not also checked against the minimum.
      issues.push(issueFrom("extra-over-maximum"));
    } else if (shorterThan(image.width, image.height, EXTRA_MIN_SIDE)) {
      issues.push(issueFrom("extra-under-minimum"));
    }
  }
  if (isOverFileSize(image)) issues.push(issueFrom(isMain ? "main-over-file-size" : "extra-over-file-size"));
  if (lacksAlt(image)) issues.push(issueFrom("no-alt-text"));

  return issues;
}

/** How many of the product's images break a rule on their own: size, pixel count, file size or alt text. */
export function imagesWithIssues(images: ProductImage[]): number {
  return images.filter((image, index) => issuesForImage(image, index).length > 0).length;
}
