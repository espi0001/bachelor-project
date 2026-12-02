/** The short image status shown as a badge in the product list, taken from the product's most serious image issue. */

import type { ImageIssue } from "@/app/overview/image-requirements";
import type { ProductImage } from "@/lib/shopify/products";
import type { BadgeVariant } from "@/components/ui/badge";
import { ISSUE_TYPE_FILTERS, matchesIssueType, type IssueTypeFilter } from "@/lib/product-filters";

const STATUS_LABELS: Record<Exclude<IssueTypeFilter, "all">, string> = {
  noImage: "Missing",
  tooSmall: "Too small",
  tooLarge: "Too large",
  noAltText: "No alt text",
};

/**
 * True when an image has no width or height. Shopify leaves both null when it does not host the file, and the
 * size rules skip such images, so no issues does not mean they passed.
 */
export function hasUnknownSize(images: ProductImage[]): boolean {
  return images.some((image) => image.width === null || image.height === null);
}

/** Issues come with errors first, so the first one decides the badge. */
export function imageStatus(issues: ImageIssue[], images: ProductImage[]): { variant: BadgeVariant; label: string } {
  const [first] = issues;
  if (!first) {
    return hasUnknownSize(images) ? { variant: "warning", label: "Not checked" } : { variant: "success", label: "OK" };
  }

  const type = ISSUE_TYPE_FILTERS.find((filter) => filter !== "all" && matchesIssueType([first], filter));
  return {
    variant: first.severity === "error" ? "error" : "warning",
    // Issues without a type of their own, e.g. when not all images could be read.
    label: type && type !== "all" ? STATUS_LABELS[type] : "Not checked",
  };
}
