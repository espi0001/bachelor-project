/** Sorting a product list by product name, image count, image status or the number of issue lines. */

import {
  IMAGE_STATUS_LABELS,
  imageStatus,
  issueLines,
  type ImageStatusLabel,
} from "@/components/image-issues/image-status";
import type { ImageIssue } from "@/lib/image-requirements";
import type { CheckNeed } from "@/lib/instant/image-check";
import type { ProductImage } from "@/lib/product";

export type SortDirection = "ascending" | "descending";

export type SortableProduct = {
  title: string;
  imageCount: number;
  imageStatus: ImageStatusLabel;
  /** Lines in the Issues column, including "size unknown" lines that are not catalog issues. */
  issueCount: number;
};

// One collator for all compares: "Snowboard 2" before "Snowboard 10", and case is ignored.
const COLLATOR = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** A to Z. Also used by the overview's own order, so names line up the same way in every sort. */
export function compareNames(a: string, b: string): number {
  return COLLATOR.compare(a, b);
}

type ColumnCompare = (a: SortableProduct, b: SortableProduct) => number;

// IMAGE_STATUS_LABELS is worst first, so ascending puts errors at the top.
function compareImageStatus(a: SortableProduct, b: SortableProduct): number {
  return IMAGE_STATUS_LABELS.indexOf(a.imageStatus) - IMAGE_STATUS_LABELS.indexOf(b.imageStatus);
}

// One record per column, so a new column does not need a matching entry in several maps.
export const SORT_COLUMNS = [
  {
    id: "name",
    heading: "Product name",
    ascending: "A to Z",
    descending: "Z to A",
    compare: ((a, b) => compareNames(a.title, b.title)) satisfies ColumnCompare,
  },
  {
    id: "images",
    heading: "Images",
    ascending: "fewest first",
    descending: "most first",
    compare: ((a, b) => a.imageCount - b.imageCount) satisfies ColumnCompare,
  },
  {
    id: "imageStatus",
    heading: "Image status",
    ascending: "errors first",
    descending: "OK first",
    compare: compareImageStatus,
  },
  {
    id: "issues",
    heading: "Issues",
    ascending: "fewest first",
    descending: "most first",
    compare: ((a, b) => a.issueCount - b.issueCount) satisfies ColumnCompare,
  },
] as const;

export type SortColumn = (typeof SORT_COLUMNS)[number]["id"];

export type ColumnSort = {
  column: SortColumn;
  direction: SortDirection;
};

function sortColumn(id: SortColumn) {
  const column = SORT_COLUMNS.find((item) => item.id === id);
  if (!column) throw new Error(`Unknown sort column: ${id}`);
  return column;
}

/**
 * A different column starts at its low end (A, fewest, errors).
 * With `canClear`, a third click on the same column goes back to the list's own order (null).
 */
export function nextColumnSort(
  current: ColumnSort | null,
  column: SortColumn,
  { canClear }: { canClear: boolean },
): ColumnSort | null {
  if (current === null || current.column !== column) return { column, direction: "ascending" };
  if (current.direction === "ascending") return { column, direction: "descending" };
  return canClear ? null : { column, direction: "ascending" };
}

export function columnSortLabel(sort: ColumnSort): string {
  const column = sortColumn(sort.column);
  return `sorted by ${column.heading.toLowerCase()} ${column[sort.direction]}`;
}

/** `checkNeed` gives a product that was never synced the same status and issue count as its card. */
export function toSortableProduct(
  product: { title: string; images: ProductImage[] },
  issues: ImageIssue[],
  checkNeed?: CheckNeed,
): SortableProduct {
  return {
    title: product.title,
    imageCount: product.images.length,
    imageStatus: imageStatus(issues, product.images, checkNeed).label,
    issueCount: checkNeed === "not-checked" ? issues.length : issueLines(issues, product.images).length,
  };
}

export function sortProducts<T extends SortableProduct>(items: T[], sort: ColumnSort | null): T[] {
  if (sort === null) return items;
  const direction = sort.direction === "ascending" ? 1 : -1;
  const compare = sortColumn(sort.column).compare;
  // Names stay A to Z when the column values match, in both directions.
  return [...items].sort((a, b) => direction * compare(a, b) || compareNames(a.title, b.title));
}
