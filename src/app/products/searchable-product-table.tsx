"use client";
/** The products as a list (cards, or rows from 547px up), split into pages with search, filters and sorting by name (Figma "Products", 497:1983 and 497:2409). */

import { useRef, useState, type ReactNode } from "react";
import { NAME_SORT_LABEL, nextNameSort, sortByName, type NameSort } from "@/components/product-list/name-sort";
import { ProductList } from "@/components/product-list/product-list";
import { countLabel, formatNumber, useProductPages } from "@/components/product-list/use-product-pages";
import { ProductFilterBar } from "@/components/product-filter-bar";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import type { ImageIssue } from "@/lib/image-requirements";
import {
  NO_PRODUCT_FILTERS,
  hasProductFilters,
  matchesProductFilters,
  type ProductFilters,
} from "@/lib/product-filters";
import type { Product } from "@/lib/shopify/products";

type SearchableProductTableProps = {
  /** Each card is rendered on the server, because ProductCard imports server-only code. Needs a key. */
  products: { title: string; status: Product["status"]; issues: ImageIssue[]; card: ReactNode }[];
};

export function SearchableProductTable({ products }: SearchableProductTableProps) {
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(NO_PRODUCT_FILTERS);
  // Starts A to Z, like Shopify's own list, and a click only flips it. Sorted here too, because Shopify's order can
  // differ (e.g. "10" before "2").
  const [nameSort, setNameSort] = useState<NameSort | null>("ascending");
  const inputRef = useRef<HTMLInputElement>(null);
  const firstFilterRef = useRef<HTMLSelectElement>(null);

  // Spaces around the text are ignored, so a field with only spaces shows every product.
  const searchText = search.trim();
  const normalizedSearch = searchText.toLowerCase();
  const matches = sortByName(
    products.filter(
      (product) =>
        product.title.toLowerCase().includes(normalizedSearch) && matchesProductFilters(product, filters),
    ),
    nameSort,
  );
  const isSearching = searchText !== "";
  const isFiltering = hasProductFilters(filters);
  const hasMatches = matches.length > 0;

  const pages = useProductPages(matches.length);

  function changeSearch(value: string) {
    setSearch(value);
    pages.resetPage();
  }

  function changeFilters(nextFilters: ProductFilters) {
    setFilters(nextFilters);
    pages.resetPage();
  }

  // The sort is part of the status, because a screen reader does not always read a focused button's new label.
  let status = `${pages.rangeLabel}, sorted by product name ${NAME_SORT_LABEL[nameSort ?? "ascending"]}`;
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
        <ProductList
          heading={
            isSearching || isFiltering
              ? `${formatNumber(matches.length)} of ${countLabel(products.length)}`
              : countLabel(products.length)
          }
          cards={matches.slice(pages.start, pages.end).map(({ card }) => card)}
          pages={pages}
          nameSort={nameSort}
          onNameSortClick={() => {
            setNameSort(nextNameSort(nameSort, { canClear: false }));
            pages.resetPage();
          }}
        />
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
