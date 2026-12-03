/** The column names above the product list, shown where the cards become rows (Figma 522:2389). */

// Shared with ProductCard, so the names line up with the values. Up to xl the rows are compact: the thumbnail has its
// own column and the issues sit on a second line. Images waits until lg, or the name gets too little room. From xl up
// the widths are Figma's, as shares of the row: Product 250, Images 110, Status 140, Issues 300, Open 120.
export const PRODUCT_COLUMNS =
  "rows:grid rows:grid-cols-[6.25rem_minmax(0,1fr)_7.75rem_0.75rem] rows:items-center rows:gap-x-3 rows:px-4 lg:grid-cols-[6.25rem_minmax(0,1fr)_6.5rem_7.75rem_4.75rem] xl:grid-cols-[minmax(0,250fr)_minmax(0,110fr)_minmax(0,140fr)_minmax(0,300fr)_minmax(0,120fr)] xl:gap-x-4 xl:px-5";

export function ProductListHeader() {
  return (
    // Hidden from screen readers, because every card has its own labels.
    <div
      aria-hidden="true"
      className={`hidden border-t border-default bg-zinc-100 py-2.5 typography-label text-secondary dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-400 ${PRODUCT_COLUMNS}`}
    >
      <span className="rows:max-xl:col-span-2">Product</span>
      <span className="hidden lg:block">Images</span>
      <span>Status</span>
      <span className="hidden xl:block">Issues</span>
    </div>
  );
}
