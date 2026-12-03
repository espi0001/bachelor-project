/**
 * The image status of a product or a single image (Error, Warning, OK, Not checked) and the issue lines shown under it.
 * Used by the product list, the overview and the product page.
 */

import type { ImageIssue } from "@/lib/image-requirements";
import { imageRule } from "@/lib/image-rules/catalog";
import type { ProductImage } from "@/lib/shopify/products";
import type { BadgeVariant } from "@/components/ui/badge";
import type { IssueLine } from "./issue-summary";

const SIZE_UNKNOWN: IssueLine = { severity: "not_checked", text: imageRule("size-unknown").issueText };

/**
 * True when an image has no width or height. Shopify leaves both null when it does not host the file, and the
 * size rules skip such images, so no issues does not mean they passed.
 */
export function hasUnknownSize(images: ProductImage[]): boolean {
  return images.some((image) => image.width === null || image.height === null);
}

/**
 * An error always wins. Without one, an image with no size says Not checked, because the size rules, which can
 * give errors, were skipped for it; a warning or OK would claim more than was checked.
 */
export function imageStatus(issues: ImageIssue[], images: ProductImage[]): { variant: BadgeVariant; label: string } {
  if (issues.some((issue) => issue.severity === "error")) return { variant: "error", label: "Error" };
  if (hasUnknownSize(images)) return { variant: "warning", label: "Not checked" };
  if (issues.length > 0) return { variant: "warning", label: "Warning" };
  return { variant: "success", label: "OK" };
}

/** The lines under the badge, in the badge's order: errors, then "Image size unknown" when it applies, then warnings. */
export function issueLines(issues: ImageIssue[], images: ProductImage[]): IssueLine[] {
  if (!hasUnknownSize(images)) return issues;
  const errors = issues.filter((issue) => issue.severity === "error");
  const warnings = issues.filter((issue) => issue.severity !== "error");
  return [...errors, SIZE_UNKNOWN, ...warnings];
}
