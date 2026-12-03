/**
 * The column names above the product list, shown where the cards become rows (Figma 522:2389).
 * The product name can be clicked to sort the list, so that button is also shown above the cards on phones.
 */

import { Icon } from "@/components/ui/icon";
import type { NameSort } from "./name-sort";

// Shared with ProductCard, so the names line up with the values. Up to xl the rows are compact: the thumbnail has its
// own column and the issues sit on a second line. Images waits until lg, or the name gets too little room. From xl up
// the widths are Figma's, as shares of the row: Product 250, Images 110, Status 140, Issues 300, Open 120.
export const PRODUCT_COLUMNS =
  "rows:grid rows:grid-cols-[6.25rem_minmax(0,1fr)_7.75rem_0.75rem] rows:items-center rows:gap-x-3 rows:px-4 lg:grid-cols-[6.25rem_minmax(0,1fr)_6.5rem_7.75rem_4.75rem] xl:grid-cols-[minmax(0,250fr)_minmax(0,110fr)_minmax(0,140fr)_minmax(0,300fr)_minmax(0,120fr)] xl:gap-x-4 xl:px-5";

const SORT_LABEL: Record<NameSort, string> = {
  ascending: "A to Z",
  descending: "Z to A",
};

type ProductListHeaderProps = {
  nameSort: NameSort | null;
  onNameSortClick: () => void;
};

export function ProductListHeader({ nameSort, onNameSortClick }: ProductListHeaderProps) {
  return (
    <div
      className={`flex pb-2 typography-label text-secondary rows:border-t rows:border-default rows:bg-zinc-100 rows:py-2.5 dark:text-zinc-400 rows:dark:border-white/15 rows:dark:bg-zinc-900 ${PRODUCT_COLUMNS}`}
    >
      <span className="rows:max-xl:col-span-2">
        <button
          type="button"
          onClick={onNameSortClick}
          aria-label={`Sort by product name${nameSort ? `, now sorted ${SORT_LABEL[nameSort]}` : ""}`}
          className="-mx-1 flex cursor-pointer items-center gap-1 rounded-sm px-1 hover:text-primary focus-ring dark:hover:text-zinc-100"
        >
          Product name
          {/* Always an icon, so it is clear the list can be sorted even before it is. */}
          {nameSort ? (
            <Icon name="sort-chevron-down" size="xs" className={nameSort === "ascending" ? "rotate-180" : undefined} />
          ) : (
            <Icon name="chevron-up-down" size="xs" />
          )}
        </button>
      </span>
      {/* Hidden from screen readers, because every card has its own labels. */}
      <span aria-hidden="true" className="hidden lg:block">
        Images
      </span>
      {/* Could also sort the list (errors first), so the overview shows that it starts sorted by status. Left out for now. */}
      <span aria-hidden="true" className="hidden rows:block">
        Status
      </span>
      <span aria-hidden="true" className="hidden xl:block">
        Issues
      </span>
    </div>
  );
}
