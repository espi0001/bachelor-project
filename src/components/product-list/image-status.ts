/** The image status shown as a badge in the product list: Error, Warning, OK, or Not checked. */

import type { ImageIssue } from "@/lib/image-requirements";
import type { ProductImage } from "@/lib/shopify/products";
import type { BadgeVariant } from "@/components/ui/badge";

/**
 * True when an image has no width or height. Shopify leaves both null when it does not host the file, and the
 * size rules skip such images, so no issues does not mean they passed.
 */
export function hasUnknownSize(images: ProductImage[]): boolean {
  return images.some((image) => image.width === null || image.height === null);
}

/** Issues come with errors first, so the first one decides the badge. The issues column names them. */
export function imageStatus(issues: ImageIssue[], images: ProductImage[]): { variant: BadgeVariant; label: string } {
  const [first] = issues;
  if (!first) {
    return hasUnknownSize(images) ? { variant: "warning", label: "Not checked" } : { variant: "success", label: "OK" };
  }
  return first.severity === "error" ? { variant: "error", label: "Error" } : { variant: "warning", label: "Warning" };
}
