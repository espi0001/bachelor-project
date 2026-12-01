/** The short image status shown as a badge in the product list, taken from the product's most serious image issue. */

import type { ImageIssue } from "@/app/overview/image-requirements";
import type { BadgeVariant } from "@/components/ui/badge";
import { ISSUE_TYPE_FILTERS, matchesIssueType, type IssueTypeFilter } from "@/lib/product-filters";

const STATUS_LABELS: Record<Exclude<IssueTypeFilter, "all">, string> = {
  noImage: "Missing",
  tooSmall: "Too small",
  tooLarge: "Too large",
  noAltText: "No alt text",
};

/** Issues come with errors first, so the first one decides the badge. */
export function imageStatus(issues: ImageIssue[]): { variant: BadgeVariant; label: string } {
  const [first] = issues;
  if (!first) return { variant: "success", label: "OK" };

  const type = ISSUE_TYPE_FILTERS.find((filter) => filter !== "all" && matchesIssueType([first], filter));
  return {
    variant: first.severity === "error" ? "error" : "warning",
    // Issues without a type of their own, e.g. when not all images could be read.
    label: type && type !== "all" ? STATUS_LABELS[type] : "Not checked",
  };
}
