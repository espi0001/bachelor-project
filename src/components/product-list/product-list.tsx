"use client";
/** A page of product cards with a heading, column names and pagination: cards on phones, a bordered table of rows from 547px up (Figma 497:1983). */

import { useRef, type ReactNode } from "react";
import { ProductListHeader } from "./product-list-header";
import { ProductPagination } from "./product-pagination";
import type { NameSort } from "./name-sort";
import type { ProductPages } from "./use-product-pages";

type ProductListProps = {
  heading: string;
  /** Shown next to the heading, e.g. a filter. */
  headingAction?: ReactNode;
  /** The cards on the current page. Each needs a key. */
  cards: ReactNode[];
  pages: ProductPages;
  /** Shown instead of the list when there are no cards. */
  emptyMessage?: string;
  id?: string;
  /** The order of the cards, chosen with the product name column. The caller sorts the cards. */
  nameSort: NameSort | null;
  onNameSortClick: () => void;
};

export function ProductList({
  heading,
  headingAction,
  cards,
  pages,
  emptyMessage,
  id,
  nameSort,
  onNameSortClick,
}: ProductListProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  return (
    <section
      id={id}
      aria-labelledby={id ? `${id}-heading` : undefined}
      className="scroll-mt-20 rows:rounded-lg rows:border rows:border-default rows:bg-surface rows:pt-4 rows:dark:border-white/15 rows:dark:bg-zinc-950"
    >
      <div className="flex flex-col gap-3 pb-3 rows:px-4 sm:flex-row sm:items-center sm:justify-between xl:px-5">
        <h2
          id={id ? `${id}-heading` : undefined}
          ref={headingRef}
          tabIndex={-1}
          className="scroll-mt-20 typography-heading-section text-primary outline-none dark:text-zinc-100"
        >
          {heading}
        </h2>
        {headingAction}
      </div>
      {cards.length === 0 ? (
        <p className="typography-body text-secondary rows:border-t rows:border-default rows:px-4 rows:py-6 rows:dark:border-white/15 xl:px-5 dark:text-zinc-400">
          {emptyMessage}
        </p>
      ) : (
        <>
          <ProductListHeader nameSort={nameSort} onNameSortClick={onNameSortClick} />
          {/* Safari drops the list role from lists without bullets, so it is set here. */}
          <ul role="list" aria-label="Products" className="flex flex-col gap-2 rows:gap-0">
            {cards}
          </ul>
          <ProductPagination
            currentPage={pages.currentPage}
            pageCount={pages.pageCount}
            pageSize={pages.pageSize}
            rangeLabel={pages.rangeLabel}
            onPageChange={(nextPage) => {
              pages.changePage(nextPage);
              // Brings the user to the top of the new page, and keeps focus when the clicked button gets disabled.
              headingRef.current?.focus();
            }}
            onPageSizeChange={pages.changePageSize}
          />
        </>
      )}
    </section>
  );
}
