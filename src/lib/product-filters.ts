/** The filters for a list of products: their options, labels and rules. Has no server code, so client components can use it. */

// The image rules and the status filter belong to the overview. They are only read here, so both pages follow the same rules.
import type { ImageIssue } from "@/app/overview/image-requirements";
import { matchesStatus, type StatusFilter } from "@/app/overview/overview-query";
import type { Product } from "@/lib/shopify/products";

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

export const ISSUE_TYPE_FILTERS = ["all", "noImage", "tooSmall", "tooLarge", "noAltText"] as const;
export type IssueTypeFilter = (typeof ISSUE_TYPE_FILTERS)[number];

export const ISSUE_TYPE_FILTER_LABEL: Record<IssueTypeFilter, string> = {
  all: "All",
  noImage: "No image",
  tooSmall: "Image too small",
  tooLarge: "Image too large",
  noAltText: "No alt text",
};

// An issue has no id, so its kind is read from its text. Must match the texts in overview/image-requirements.ts:
// if one is changed there without being changed here, that filter finds nothing.
const ISSUE_TYPE_TEXTS: Record<Exclude<IssueTypeFilter, "all">, readonly string[]> = {
  noImage: ["No image"],
  tooSmall: [
    "Main image under 100×100",
    "Extra image under 100×100",
    "Image under 500×500 until 31 January 2027",
  ],
  tooLarge: ["Main image over 64 megapixels", "Extra image over 64 megapixels"],
  noAltText: ["No alt text"],
};

export function matchesIssueType(issues: ImageIssue[], filter: IssueTypeFilter): boolean {
  return filter === "all" || issues.some((issue) => ISSUE_TYPE_TEXTS[filter].includes(issue.text));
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
