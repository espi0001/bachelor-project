/** The bar below the products list: the range shown, products per page, and previous, page number and next buttons. */

import type { ComponentProps } from "react";
import { Icon } from "@/components/ui/icon";

export const PAGE_SIZES = [20, 50, 100] as const;
export type PageSize = (typeof PAGE_SIZES)[number];

type ProductPaginationProps = {
  currentPage: number;
  pageCount: number;
  pageSize: PageSize;
  rangeLabel: string;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: PageSize) => void;
};

/** The first page, the last page and the pages around the current one. "gap" stands for the pages left out. */
function pageItems(currentPage: number, pageCount: number): (number | "gap")[] {
  const pages = Array.from({ length: pageCount }, (_, i) => i + 1).filter(
    (page) => page === 1 || page === pageCount || Math.abs(page - currentPage) <= 1,
  );
  return pages.flatMap((page, i) => (i > 0 && page - pages[i - 1] > 1 ? ["gap" as const, page] : [page]));
}

export function ProductPagination({
  currentPage,
  pageCount,
  pageSize,
  rangeLabel,
  onPageChange,
  onPageSizeChange,
}: ProductPaginationProps) {
  return (
    // Stacked and centered on phones, one row from md up.
    <div className="flex flex-col items-center gap-3 py-3 typography-label-sm md:flex-row md:justify-between rows:border-t rows:border-default rows:px-4 rows:dark:border-white/15 xl:px-5">
        <div className="flex items-center gap-1">
          <label htmlFor="products-per-page" className="text-primary dark:text-zinc-100">
            Results per page
          </label>
          <div className="relative">
            {/* 16px text on phones keeps iOS from zooming in on focus. */}
            <select
              id="products-per-page"
              value={pageSize}
              onChange={(event) => {
                const nextSize = PAGE_SIZES.find((size) => size === Number(event.target.value));
                if (nextSize) onPageSizeChange(nextSize);
              }}
              className="h-8 cursor-pointer appearance-none rounded-md pl-2 pr-7 text-base font-semibold text-primary hover:bg-subtle focus-ring md:text-sm dark:text-zinc-100 dark:hover:bg-white/10"
            >
              {PAGE_SIZES.map((size) => (
                // The browser draws the open list, so dark mode needs its colours set here.
                <option key={size} value={size} className="dark:bg-zinc-950 dark:text-zinc-100">
                  {size}
                </option>
              ))}
            </select>
            <Icon
              name="chevron-down"
              size="xs"
              className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-secondary dark:text-zinc-400"
            />
          </div>
        </div>
        <nav aria-label="Product pages">
          <ul className="flex items-center rounded-md border border-default bg-surface dark:border-white/15 dark:bg-zinc-950">
            <li>
              <PageButton
                aria-label="Previous page"
                disabled={currentPage === 1}
                onClick={() => onPageChange(currentPage - 1)}
              >
                <Icon name="chevron-left" size="xs" />
              </PageButton>
            </li>
            {pageItems(currentPage, pageCount).map((item, i) =>
              item === "gap" ? (
                <li key={`gap-${i}`} aria-hidden="true" className="px-1 text-secondary dark:text-zinc-400">
                  …
                </li>
              ) : (
                <li key={item}>
                  <PageButton
                    aria-label={`Page ${item}`}
                    aria-current={item === currentPage ? "page" : undefined}
                    onClick={() => onPageChange(item)}
                  >
                    {item}
                  </PageButton>
                </li>
              ),
            )}
            <li>
              <PageButton
                aria-label="Next page"
                disabled={currentPage === pageCount}
                onClick={() => onPageChange(currentPage + 1)}
              >
                <Icon name="chevron-right" size="xs" />
              </PageButton>
            </li>
          </ul>
        </nav>
        <p className="text-secondary dark:text-zinc-400">{rangeLabel}</p>
    </div>
  );
}

/** Not `Button`, because its variants either have their own border and fill or are text only. */
function PageButton(props: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className="flex h-8 min-w-8 cursor-pointer items-center justify-center rounded-md px-1 text-secondary not-disabled:hover:bg-subtle not-disabled:hover:text-primary focus-ring disabled:cursor-not-allowed disabled:opacity-40 aria-[current=page]:font-semibold aria-[current=page]:text-primary dark:text-zinc-400 dark:not-disabled:hover:bg-white/10 dark:not-disabled:hover:text-zinc-100 dark:aria-[current=page]:text-zinc-100"
      {...props}
    />
  );
}
