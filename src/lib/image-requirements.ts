/** Applies the image-rules catalog to a product's images. The first image is the main image. */

import { imageRule, type ImageRuleId } from "@/lib/image-rules/catalog";
import { INSTANT_IMAGE_TYPE_NAMES } from "@/lib/image-types";
import type { ProductImage } from "@/lib/product";

const MAIN_MIN_SIDE = imageRule("main-under-minimum").thresholds!.minSide!;
const EXTRA_MIN_SIDE = imageRule("extra-under-minimum").thresholds!.minSide!;
const MAX_PIXELS = imageRule("main-over-maximum").thresholds!.maxPixels!;
const MAX_FILE_BYTES = imageRule("main-over-file-size").thresholds!.maxBytes!;
const MAX_EXTRA_IMAGES = imageRule("too-many-extra-images").thresholds!.maxCount!;
const MAX_COLOR_SPREAD = imageRule("single-color-image").thresholds!.maxColorSpread!;
const MIN_PRODUCT_SHARE = imageRule("product-framing").thresholds!.minShare!;
const MAX_PRODUCT_SHARE = imageRule("product-framing").thresholds!.maxShare!;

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

/** False when Instant has no file size, so the file-size rules skip the image instead of passing it. */
function isOverFileSize(image: ProductImage): boolean {
  return image.fileSize !== null && image.fileSize > MAX_FILE_BYTES;
}

// Instant's image types for a product shown on its own, and for a product in a scene. A type the catalog added itself
// is in neither, so the rule leaves it unchecked.
const PRODUCT_IMAGE_TYPES: readonly string[] = [
  INSTANT_IMAGE_TYPE_NAMES.packshot,
  INSTANT_IMAGE_TYPE_NAMES.onModelStudio,
];
const LIFESTYLE_IMAGE_TYPES: readonly string[] = [
  INSTANT_IMAGE_TYPE_NAMES.lifestyle,
  INSTANT_IMAGE_TYPE_NAMES.onModelLifestyle,
];

/** True when the image's Image type says it shows only the product, so it can be the main image. */
function isProductOnlyType(image: ProductImage): boolean {
  return image.imageType !== null && PRODUCT_IMAGE_TYPES.includes(image.imageType);
}

/**
 * The images that can become the main image: every image after the current main image whose Image type says it
 * shows the product alone. Used by the product page's Fix dialog and checked again by the server action.
 */
export function mainImageCandidates(images: ProductImage[]): ProductImage[] {
  return images.slice(1).filter(isProductOnlyType);
}

/** True when the image's Image type says it shows the product in a scene. */
function isLifestyleType(image: ProductImage): boolean {
  return image.imageType !== null && LIFESTYLE_IMAGE_TYPES.includes(image.imageType);
}

/**
 * True when the main image's Image type cannot tell whether it shows only the product: it has no type, or one the
 * app does not know. The rule then skips it instead of passing it.
 */
export function hasUncheckedImageType(image: ProductImage): boolean {
  return !isProductOnlyType(image) && !isLifestyleType(image);
}

// The pixel rules skip an image without pixel facts (not checked yet, or the check failed) instead of passing it.

/** True when one of the images has no pixel facts, so the pixel rules skipped it. */
export function hasUncheckedPixels(images: ProductImage[]): boolean {
  return images.some((image) => image.pixels === null);
}

export function isSingleColor(image: ProductImage): boolean {
  return image.pixels !== null && image.pixels.colorSpread <= MAX_COLOR_SPREAD;
}

export function hasBorder(image: ProductImage): boolean {
  return image.pixels?.hasBorder === true;
}

/** A single-colour image has no product to measure, so only the single-colour rule applies to it. */
function isBadlyFramed(image: ProductImage): boolean {
  const share = image.pixels?.productShare ?? null;
  return share !== null && !isSingleColor(image) && (share < MIN_PRODUCT_SHARE || share > MAX_PRODUCT_SHARE);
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
 * Size rules skip images with no width or height: Instant has neither when Shopify did not host the file.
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
  if (main && isLifestyleType(main)) attention.push(issueFrom("main-lifestyle-image"));
  // Framing is only checked on the main image: extra images are often lifestyle images, where the product is meant to
  // fill less of the image.
  if (main && isBadlyFramed(main)) attention.push(issueFrom("product-framing"));
  if (images.some(isSingleColor)) errors.push(issueFrom("single-color-image"));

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
  if (images.some(hasBorder)) attention.push(issueFrom("no-border"));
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

  if (isSingleColor(image)) issues.push(issueFrom("single-color-image"));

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
  if (isMain && isLifestyleType(image)) issues.push(issueFrom("main-lifestyle-image"));
  if (isMain && isBadlyFramed(image)) issues.push(issueFrom("product-framing"));
  if (hasBorder(image)) issues.push(issueFrom("no-border"));
  if (lacksAlt(image)) issues.push(issueFrom("no-alt-text"));

  return issues;
}

/**
 * How many of the product's images break a rule on their own: size, pixel count, file size, image type, alt text or a
 * pixel rule.
 */
export function imagesWithIssues(images: ProductImage[]): number {
  return images.filter((image, index) => issuesForImage(image, index).length > 0).length;
}
