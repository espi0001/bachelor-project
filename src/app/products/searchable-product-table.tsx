"use client";
/** The products as a list (cards, or rows from 547px up), split into pages with search and filters (Figma "Products", 497:1983 and 497:2409). */

import { useRef, useState, type ReactNode } from "react";
import { ProductFilterBar } from "@/components/product-filter-bar";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import type { ImageIssue } from "@/app/overview/image-requirements";
import {
  NO_PRODUCT_FILTERS,
  hasProductFilters,
  matchesProductFilters,
  type ProductFilters,
} from "@/lib/product-filters";
import type { Product } from "@/lib/shopify/products";
import { ProductListHeader } from "./product-list-header";
import { PAGE_SIZES, ProductPagination, type PageSize } from "./product-pagination";

type SearchableProductTableProps = {
  /** Each card is rendered on the server, because ProductCard imports server-only code. Needs a key. */
  products: { title: string; status: Product["status"]; issues: ImageIssue[]; card: ReactNode }[];
};

/** 1250 → "1,250". The locale is fixed, so the server and the browser write the same text. */
function formatNumber(value: number): string {
  return value.toLocaleString("en-US");
}

function countLabel(count: number): string {
  return `${formatNumber(count)} product${count === 1 ? "" : "s"}`;
}

export function SearchableProductTable({ products }: SearchableProductTableProps) {
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(NO_PRODUCT_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(PAGE_SIZES[0]);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const firstFilterRef = useRef<HTMLSelectElement>(null);

  // Spaces around the text are ignored, so a field with only spaces shows every product.
  const searchText = search.trim();
  const normalizedSearch = searchText.toLowerCase();
  const matches = products.filter(
    (product) =>
      product.title.toLowerCase().includes(normalizedSearch) && matchesProductFilters(product, filters),
  );
  const isSearching = searchText !== "";
  const isFiltering = hasProductFilters(filters);
  const hasMatches = matches.length > 0;

  // Clamped, because the list can get shorter than the page the user was on.
  const pageCount = Math.max(1, Math.ceil(matches.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * pageSize;
  const visible = matches.slice(start, start + pageSize);
  const rangeLabel = `Showing ${formatNumber(start + 1)} to ${formatNumber(start + visible.length)} of ${countLabel(matches.length)}`;

  function changeSearch(value: string) {
    setSearch(value);
    setPage(1);
  }

  function changeFilters(nextFilters: ProductFilters) {
    setFilters(nextFilters);
    setPage(1);
  }

  function changePage(nextPage: number) {
    setPage(nextPage);
    // Brings the user to the top of the new page, and keeps focus when the clicked button gets disabled.
    headingRef.current?.focus();
  }

  function changePageSize(nextSize: PageSize) {
    setPageSize(nextSize);
    // Stays on the page that has the first product the user was looking at.
    setPage(Math.floor(start / nextSize) + 1);
  }

  let status = rangeLabel;
  if (!hasMatches) {
    if (isSearching && isFiltering) status = `No products match “${searchText}” and the chosen filters.`;
    else if (isSearching) status = `No products match “${searchText}”.`;
    else status = "No products match the chosen filters.";
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        {/* The filters sit next to the search field when there is room for both, as in Figma. */}
        <div className="flex flex-col gap-3 xl:flex-row">
          {/* Fills the space it has at every width. 16px text (typography-body) also keeps iOS from zooming in on focus. */}
          <div className="relative w-full xl:w-auto xl:flex-1">
            <label htmlFor="product-search" className="sr-only">
              Search products
            </label>
            <Icon
              name="search"
              size="xs"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-secondary dark:text-zinc-400"
            />
            {/* The 1px border is part of Figma's 12/10 padding, so the padding is 1px less on those sides. */}
            <input
              ref={inputRef}
              id="product-search"
              type="search"
              value={search}
              onChange={(event) => changeSearch(event.target.value)}
              placeholder="Search products"
              autoComplete="off"
              className="w-full rounded-md border border-default bg-surface py-2.25 pl-9 pr-11 [&::-webkit-search-cancel-button]:hidden typography-body text-primary placeholder:text-secondary hover:border-zinc-400 focus-ring dark:border-white/15 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-400 dark:hover:border-white/30"
            />
            {/* Our own clear button, because the browser's built-in one cannot be reached with Tab. */}
            {search !== "" && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  changeSearch("");
                  // The button disappears, so keyboard focus moves back to the field instead of being lost.
                  inputRef.current?.focus();
                }}
                className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm text-secondary hover:bg-subtle hover:text-primary focus-ring dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100"
              >
                <Icon name="close" size="xs" />
              </button>
            )}
          </div>
          <ProductFilterBar filters={filters} onChange={changeFilters} firstFilterRef={firstFilterRef} />
        </div>
        {isFiltering && (
          <Button
            variant="tertiary"
            leadingIcon="close"
            className="self-start"
            onClick={() => {
              changeFilters(NO_PRODUCT_FILTERS);
              // The button disappears, so keyboard focus moves to the filters instead of being lost.
              firstFilterRef.current?.focus();
            }}
          >
            Clear filters
          </Button>
        )}
      </div>

      {hasMatches && (
        <div className="rows:rounded-lg rows:border rows:border-default rows:bg-surface rows:pt-4 rows:dark:border-white/15 rows:dark:bg-zinc-950">
          <h2
            ref={headingRef}
            tabIndex={-1}
            className="scroll-mt-20 pb-3 typography-heading-section outline-none rows:px-4 xl:px-5"
          >
            {isSearching || isFiltering ? `${formatNumber(matches.length)} of ${countLabel(products.length)}` : countLabel(products.length)}
          </h2>
          <ProductListHeader />
          {/* Safari drops the list role from lists without bullets, so it is set here. */}
          <ul role="list" aria-label="Products" className="flex flex-col gap-2 rows:gap-0">
            {visible.map(({ card }) => card)}
          </ul>
          <ProductPagination
            currentPage={currentPage}
            pageCount={pageCount}
            pageSize={pageSize}
            rangeLabel={rangeLabel}
            onPageChange={changePage}
            onPageSizeChange={changePageSize}
          />
        </div>
      )}

      {/* Always in the page, so screen readers announce changes. Only visible when nothing matches. */}
      <p
        role="status"
        className={hasMatches ? "sr-only" : "typography-body wrap-anywhere text-secondary dark:text-zinc-400"}
      >
        {status}
      </p>
    </div>
  );
}
