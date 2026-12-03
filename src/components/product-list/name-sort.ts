/** Sorting a product list by product name: the directions, the next one on a click, and the sort itself. */

/** The same words as `aria-sort`, so they can be passed to it directly. */
export type NameSort = "ascending" | "descending";

/**
 * The direction after a click on the column name. With `canClear`, a third click goes back to the list's own order
 * (null), e.g. errors first on the overview.
 */
export function nextNameSort(current: NameSort | null, canClear: boolean): NameSort | null {
  if (current === null) return "ascending";
  if (current === "ascending") return "descending";
  return canClear ? null : "ascending";
}

// One collator for all compares: "Snowboard 2" before "Snowboard 10", and case is ignored.
const COLLATOR = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** A sorted copy. With no direction the list keeps its order. */
export function sortByName<T extends { title: string }>(items: T[], sort: NameSort | null): T[] {
  if (sort === null) return items;
  const direction = sort === "ascending" ? 1 : -1;
  return [...items].sort((a, b) => direction * COLLATOR.compare(a.title, b.title));
}
