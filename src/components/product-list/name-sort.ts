/** Sorting a product list by product name: the directions, the next one on a click, and the sort itself. */

export type NameSort = "ascending" | "descending";

/** How the direction is said in the header button and in the list's status text. */
export const NAME_SORT_LABEL: Record<NameSort, string> = {
  ascending: "A to Z",
  descending: "Z to A",
};

/**
 * The direction after a click on the column name. With `canClear`, a third click goes back to the list's own order
 * (null), e.g. errors first on the overview.
 */
export function nextNameSort(current: NameSort | null, { canClear }: { canClear: boolean }): NameSort | null {
  if (current === null) return "ascending";
  if (current === "ascending") return "descending";
  return canClear ? null : "ascending";
}

// One collator for all compares: "Snowboard 2" before "Snowboard 10", and case is ignored.
const COLLATOR = new Intl.Collator("en", { numeric: true, sensitivity: "base" });

/** A to Z. Also used by the overview's own order, so names line up the same way in every sort. */
export function compareNames(a: string, b: string): number {
  return COLLATOR.compare(a, b);
}

/** A sorted copy. With no direction the list keeps its order. */
export function sortByName<T extends { title: string }>(items: T[], sort: NameSort | null): T[] {
  if (sort === null) return items;
  const direction = sort === "ascending" ? 1 : -1;
  return [...items].sort((a, b) => direction * compareNames(a.title, b.title));
}
