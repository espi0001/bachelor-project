/** The filters for a list of products: their options, labels and rules. Has no server code, so client components can use it. */

import type { ImageIssue } from "@/lib/image-requirements";
import type { ImageRuleId } from "@/lib/image-rules/catalog";
import type { Product } from "@/lib/product";

// The product's status in Instant

export const STATUS_FILTERS = ["all", "active", "draft", "archived", "unlisted"] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number];

export const STATUS_FILTER_LABEL: Record<StatusFilter, string> = {
  all: "All",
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
} as const satisfies Record<Exclude<StatusFilter, "all">, Product["status"]>;

export function matchesStatus(status: Product["status"], filter: StatusFilter): boolean {
  return filter === "all" || PRODUCT_STATUS[filter] === status;
}

// Whether the product has image issues, and how serious they are

export const ISSUE_FILTERS = ["all", "any", "error", "attention", "none"] as const;
export type IssueFilter = (typeof ISSUE_FILTERS)[number];

export const ISSUE_FILTER_LABEL: Record<IssueFilter, string> = {
  all: "All",
  any: "Has issues",
  error: "Error",
  attention: "Needs attention",
  none: "No issues",
};

/** A product with both errors and attention issues matches both, the same way the overview counts them. */
export function matchesIssues(issues: ImageIssue[], filter: IssueFilter): boolean {
  if (filter === "all") return true;
  if (filter === "any") return issues.length > 0;
  if (filter === "none") return issues.length === 0;
  return issues.some((issue) => issue.severity === filter);
}

// One kind of image issue

export const ISSUE_TYPE_FILTERS = [
  "all",
  "noImage",
  "tooSmall",
  "tooLarge",
  "fileTooLarge",
  "mainImageUnclear",
  "framing",
  "singleColor",
  "border",
  "noAltText",
] as const;
export type IssueTypeFilter = (typeof ISSUE_TYPE_FILTERS)[number];

export const ISSUE_TYPE_FILTER_LABEL: Record<IssueTypeFilter, string> = {
  all: "All",
  noImage: "No image",
  tooSmall: "Image too small",
  tooLarge: "Image too large",
  fileTooLarge: "File too large",
  mainImageUnclear: "Main image unclear",
  framing: "Main image framing",
  singleColor: "Single colour",
  border: "Border",
  noAltText: "No alt text",
};

// Matched on the catalog's rule ids, so rewording an issue text in the catalog does not break a filter.
const ISSUE_TYPE_RULES: Record<Exclude<IssueTypeFilter, "all">, readonly ImageRuleId[]> = {
  noImage: ["no-image"],
  tooSmall: ["main-under-minimum", "extra-under-minimum"],
  // Pixels and file size are separate limits with separate fixes (resize vs. compress), so they get separate filters.
  tooLarge: ["main-over-maximum", "extra-over-maximum"],
  fileTooLarge: ["main-over-file-size", "extra-over-file-size"],
  mainImageUnclear: ["main-lifestyle-image"],
  framing: ["product-framing"],
  singleColor: ["single-color-image"],
  border: ["no-border"],
  noAltText: ["no-alt-text"],
};

export function matchesIssueType(issues: ImageIssue[], filter: IssueTypeFilter): boolean {
  return filter === "all" || issues.some((issue) => ISSUE_TYPE_RULES[filter].includes(issue.ruleId));
}

// All filters together

export type ProductFilters = {
  issues: IssueFilter;
  issueType: IssueTypeFilter;
  status: StatusFilter;
};

export const NO_PRODUCT_FILTERS: ProductFilters = { issues: "all", issueType: "all", status: "all" };

export function hasProductFilters(filters: ProductFilters): boolean {
  return Object.values(filters).some((filter) => filter !== "all");
}

/** True if the product matches every filter. */
export function matchesProductFilters(
  product: { status: Product["status"]; issues: ImageIssue[] },
  filters: ProductFilters,
): boolean {
  return (
    matchesIssues(product.issues, filters.issues) &&
    matchesIssueType(product.issues, filters.issueType) &&
    matchesStatus(product.status, filters.status)
  );
}
