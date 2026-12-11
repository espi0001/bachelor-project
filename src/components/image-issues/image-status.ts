/**
 * The image status of a product or a single image (Error, Warning, OK, Not checked) and the issue lines shown under it.
 * Used by the product list, the overview, the product page and the approval card.
 */

import { issuesForImage, type GeneratedImageSize, type ImageIssue } from "@/lib/image-requirements";
import { imageRule } from "@/lib/image-rules/catalog";
import type { ProductImage } from "@/lib/product";
import type { BadgeVariant } from "@/components/ui/badge";
import type { IssueLine } from "./issue-summary";

/** Worst first. Sorting the product list by status uses this order. */
export const IMAGE_STATUS_LABELS = ["Error", "Not checked", "Warning", "OK"] as const;
export type ImageStatusLabel = (typeof IMAGE_STATUS_LABELS)[number];

const SIZE_UNKNOWN: IssueLine = { severity: "not_checked", text: imageRule("size-unknown").issueText };
const FILE_SIZE_UNKNOWN: IssueLine = { severity: "not_checked", text: imageRule("file-size-unknown").issueText };

/**
 * True when an image has no width or height. Instant has neither when Shopify did not host the file, and the
 * size rules skip such images, so no issues does not mean they passed.
 */
export function hasUnknownSize(images: ProductImage[]): boolean {
  return images.some((image) => image.width === null || image.height === null);
}

/** True when Instant has no file size for an image, so the file-size rules skipped it. */
export function hasUnknownFileSize(images: ProductImage[]): boolean {
  return images.some((image) => image.fileSize === null);
}

/**
 * An error always wins. Without one, an image with no size or no file size says Not checked, because the rules
 * that need them were skipped for it; a warning or OK would claim more than was checked.
 */
export function imageStatus(
  issues: ImageIssue[],
  images: ProductImage[],
): { variant: BadgeVariant; label: ImageStatusLabel } {
  if (issues.some((issue) => issue.severity === "error")) return { variant: "error", label: "Error" };
  if (hasUnknownSize(images) || hasUnknownFileSize(images)) return { variant: "warning", label: "Not checked" };
  if (issues.length > 0) return { variant: "warning", label: "Warning" };
  return { variant: "success", label: "OK" };
}

/**
 * The lines under the badge, in the badge's order: errors, then "Image size unknown" and "File size unknown" when
 * they apply, then warnings.
 */
export function issueLines(issues: ImageIssue[], images: ProductImage[]): IssueLine[] {
  const notChecked = [
    ...(hasUnknownSize(images) ? [SIZE_UNKNOWN] : []),
    ...(hasUnknownFileSize(images) ? [FILE_SIZE_UNKNOWN] : []),
  ];
  if (notChecked.length === 0) return issues;
  const errors = issues.filter((issue) => issue.severity === "error");
  const warnings = issues.filter((issue) => issue.severity !== "error");
  return [...errors, ...notChecked, ...warnings];
}

/**
 * The status of a generated image, checked with the same rules as a product's own images. It is checked as an extra
 * image, because the upload attaches it after the product's existing images. A null size (an image generated before sizes
 * were saved) gives Not checked.
 */
export function generatedImageStatus(size: GeneratedImageSize | null): {
  status: { variant: BadgeVariant; label: string };
  lines: IssueLine[];
} {
  const image: ProductImage = {
    id: "",
    url: "",
    // Not checked here: the upload always writes alt text (see sendToInstant in the approval actions).
    altText: "Set on upload",
    width: size?.width ?? null,
    height: size?.height ?? null,
    fileSize: size?.fileSize ?? null,
    // Checked as an extra image, and the image type rule only looks at the main image.
    imageType: null,
    // Generated images are not pixel checked: the user has just looked at the image and approved it.
    pixels: null,
  };
  const issues = issuesForImage(image, 1);
  return { status: imageStatus(issues, [image]), lines: issueLines(issues, [image]) };
}
