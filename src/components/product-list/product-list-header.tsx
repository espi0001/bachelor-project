/**
 * The column names above the product list, shown where the cards become rows (Figma 522:2389).
 * Each name sorts the list. Below that width the names wrap, because the columns are hidden.
 */

import { Icon } from "@/components/ui/icon";
import { SORT_COLUMNS, type ColumnSort, type SortColumn, type SortDirection } from "./product-sort";

// Shared with ProductCard, so the names line up with the values. Up to xl the rows are compact: the thumbnail has its
// own column and the issues sit on a second line. Images waits until lg, or the name gets too little room. From xl up
// the widths are Figma's, as shares of the row: Product 250, Images 110, Status 140, Issues 300, Open 120.
export const PRODUCT_COLUMNS =
  "rows:grid rows:grid-cols-[6.25rem_minmax(0,1fr)_7.75rem_0.75rem] rows:items-center rows:gap-x-3 rows:px-4 lg:grid-cols-[6.25rem_minmax(0,1fr)_6.5rem_7.75rem_4.75rem] xl:grid-cols-[minmax(0,250fr)_minmax(0,110fr)_minmax(0,140fr)_minmax(0,300fr)_minmax(0,120fr)] xl:gap-x-4 xl:px-5";

// Hidden only while that column is not in the row, so the names keep lining up. Below `rows` every name stays visible.
const COLUMN_CELL_CLASS: Record<SortColumn, string> = {
  name: "rows:max-xl:col-span-2",
  images: "rows:hidden lg:block",
  imageStatus: "",
  issues: "rows:hidden xl:block",
};

type ProductListHeaderProps = {
  sort: ColumnSort | null;
  onSort: (column: SortColumn) => void;
};

export function ProductListHeader({ sort, onSort }: ProductListHeaderProps) {
  return (
    <div
      className={`flex flex-wrap gap-x-4 gap-y-1 pb-2 typography-label text-secondary rows:border-t rows:border-default rows:bg-subtle rows:py-2.5 dark:text-zinc-400 rows:dark:border-white/15 rows:dark:bg-zinc-900 ${PRODUCT_COLUMNS}`}
    >
      {SORT_COLUMNS.map((column) => (
        <span key={column.id} className={COLUMN_CELL_CLASS[column.id]}>
          <ColumnSortButton
            column={column.id}
            heading={column.heading}
            ascending={column.ascending}
            descending={column.descending}
            direction={sort?.column === column.id ? sort.direction : null}
            onSort={onSort}
          />
        </span>
      ))}
    </div>
  );
}

type ColumnSortButtonProps = {
  column: SortColumn;
  heading: string;
  ascending: string;
  descending: string;
  direction: SortDirection | null;
  onSort: (column: SortColumn) => void;
};

function ColumnSortButton({ column, heading, ascending, descending, direction, onSort }: ColumnSortButtonProps) {
  const directionLabel = direction === "ascending" ? ascending : direction === "descending" ? descending : null;
  return (
    <button
      type="button"
      onClick={() => onSort(column)}
      aria-label={`Sort by ${heading.toLowerCase()}${directionLabel ? `, now sorted ${directionLabel}` : ""}`}
      className="-mx-1 flex cursor-pointer items-center gap-1 rounded-sm px-1 hover:text-primary focus-ring dark:hover:text-zinc-100"
    >
      {heading}
      {/* Always an icon, so it is clear the column can be sorted even before it is. */}
      {direction ? (
        <Icon name="sort-chevron-down" size="xs" className={direction === "ascending" ? "rotate-180" : undefined} />
      ) : (
        <Icon name="chevron-up-down" size="xs" />
      )}
    </button>
  );
}
