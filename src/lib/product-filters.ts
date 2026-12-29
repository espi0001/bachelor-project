/** The filters for a list of products: their options, labels and rules. Has no server code, so client components can use it. */

import type { ImageStatusLabel } from "@/components/image-issues/image-status";
import type { ImageIssue } from "@/lib/image-requirements";
import type { ImageRuleId } from "@/lib/image-rules/catalog";
import type { Product } from "@/lib/product";

// The product's status in the shop, as Instant has it. Called "Shop status" in the UI, because "Status" alone
// was read as the image status in the list (user test).

export const SHOP_STATUS_FILTERS = ["all", "active", "draft", "archived", "unlisted"] as const;
export type ShopStatusFilter = (typeof SHOP_STATUS_FILTERS)[number];

export const SHOP_STATUS_FILTER_LABEL: Record<ShopStatusFilter, string> = {
  all: "Any",
  active: "Active",
  draft: "Draft",
  archived: "Archived",
  unlisted: "Unlisted",
};

const PRODUCT_STATUS = {
  active: "ACTIVE",
  draft: "DRAFT",
  archived: "ARCHIVED",
  unlisted: "UNLISTED",
} as const satisfies Record<Exclude<ShopStatusFilter, "all">, Product["status"]>;

export function matchesShopStatus(status: Product["status"], filter: ShopStatusFilter): boolean {
  return filter === "all" || PRODUCT_STATUS[filter] === status;
}

// The image status, with the same words as the badge in the list

export const IMAGE_STATUS_FILTERS = ["all", "mustFix", "needsAttention", "notChecked", "notFullyChecked", "ok"] as const;
export type ImageStatusFilter = (typeof IMAGE_STATUS_FILTERS)[number];

export const IMAGE_STATUS_FILTER_LABEL: Record<ImageStatusFilter, string> = {
  all: "Any",
  mustFix: "Must fix",
  needsAttention: "Needs attention",
  notChecked: "Not checked",
  notFullyChecked: "Not fully checked",
  ok: "OK",
};

/**
 * Must fix and Needs attention match on the issues, the same way the overview counts them, so a product with both
 * matches both. Not checked, Not fully checked and OK match the badge, because they are not issues.
 */
export function matchesImageStatus(
  product: { issues: ImageIssue[]; imageStatus: ImageStatusLabel },
  filter: ImageStatusFilter,
): boolean {
  if (filter === "all") return true;
  if (filter === "mustFix") return product.issues.some((issue) => issue.severity === "error");
  if (filter === "needsAttention") return product.issues.some((issue) => issue.severity === "attention");
  if (filter === "notChecked") return product.imageStatus === "Not checked";
  if (filter === "notFullyChecked") return product.imageStatus === "Not fully checked";
  return product.imageStatus === "OK";
}

// One kind of image issue, called "Issue" in the UI to match the Issues column

export const ISSUE_FILTERS = [
  "all",
  "noImage",
  "tooSmall",
  "tooLarge",
  "fileTooLarge",
  "mainImageUnclear",
  "singleColor",
  "noAltText",
] as const;
export type IssueFilter = (typeof ISSUE_FILTERS)[number];

export const ISSUE_FILTER_LABEL: Record<IssueFilter, string> = {
  all: "Any",
  noImage: "No image",
  tooSmall: "Image too small",
  tooLarge: "Image too large",
  fileTooLarge: "File too large",
  mainImageUnclear: "Main image unclear",
  singleColor: "Image only one color",
  noAltText: "No alt text",
};

// Matched on the catalog's rule ids, so rewording an issue text in the catalog does not break a filter.
const ISSUE_RULES: Record<Exclude<IssueFilter, "all">, readonly ImageRuleId[]> = {
  noImage: ["no-image"],
  tooSmall: ["main-under-minimum", "extra-under-minimum"],
  // Pixels and file size are separate limits with separate fixes (resize vs. compress), so they get separate filters.
  tooLarge: ["main-over-maximum", "extra-over-maximum"],
  fileTooLarge: ["main-over-file-size", "extra-over-file-size"],
  mainImageUnclear: ["main-lifestyle-image"],
  singleColor: ["single-color-image"],
  noAltText: ["no-alt-text"],
};

export function matchesIssue(issues: ImageIssue[], filter: IssueFilter): boolean {
  return filter === "all" || issues.some((issue) => ISSUE_RULES[filter].includes(issue.ruleId));
}

// All filters together

export type ProductFilters = {
  imageStatus: ImageStatusFilter;
  issue: IssueFilter;
  shopStatus: ShopStatusFilter;
};

export const NO_PRODUCT_FILTERS: ProductFilters = {
  imageStatus: "all",
  issue: "all",
  shopStatus: "all",
};

export function hasProductFilters(filters: ProductFilters): boolean {
  return Object.values(filters).some((filter) => filter !== "all");
}

/** True if the product matches every filter. */
export function matchesProductFilters(
  product: {
    status: Product["status"];
    issues: ImageIssue[];
    imageStatus: ImageStatusLabel;
  },
  filters: ProductFilters,
): boolean {
  return (
    matchesImageStatus(product, filters.imageStatus) &&
    matchesIssue(product.issues, filters.issue) &&
    matchesShopStatus(product.status, filters.shopStatus)
  );
}
