"use client";
/** The products as a list (cards, or rows from 547px up), split into pages with search, filters and column sorting (Figma "Products", 497:1983 and 497:2409). */

import { useRef, useState, type ReactNode } from "react";
import {
  columnSortLabel,
  nextColumnSort,
  sortProducts,
  type ColumnSort,
  type SortableProduct,
  type SortColumn,
} from "@/components/product-list/product-sort";
import { ProductList } from "@/components/product-list/product-list";
import { countLabel, formatNumber, useProductPages } from "@/components/product-list/use-product-pages";
import { ProductFilterBar } from "@/components/product-filter-bar";
import { Button } from "@/components/ui/button";
import { SearchField } from "@/components/search-field";
import type { ImageIssue } from "@/lib/image-requirements";
import {
  NO_PRODUCT_FILTERS,
  hasProductFilters,
  matchesProductFilters,
  type ProductFilters,
} from "@/lib/product-filters";
import type { Product } from "@/lib/product";

type SearchableProductTableProps = {
  /** Each card is rendered on the server, because ProductCard imports server-only code. Needs a key. */
  products: (SortableProduct & { status: Product["status"]; issues: ImageIssue[]; card: ReactNode })[];
};

export function SearchableProductTable({ products }: SearchableProductTableProps) {
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState(NO_PRODUCT_FILTERS);
  // Starts A to Z. Sorted here, because Instant's order can differ (e.g. "10" before "2").
  const [sort, setSort] = useState<ColumnSort>({ column: "name", direction: "ascending" });
  const firstFilterRef = useRef<HTMLSelectElement>(null);

  // Spaces around the text are ignored, so a field with only spaces shows every product.
  const searchText = search.trim();
  const normalizedSearch = searchText.toLowerCase();
  const matches = sortProducts(
    products.filter(
      (product) =>
        product.title.toLowerCase().includes(normalizedSearch) && matchesProductFilters(product, filters),
    ),
    sort,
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
  let status = `${pages.rangeLabel}, ${columnSortLabel(sort)}`;
  if (!hasMatches) {
    if (isSearching && isFiltering) status = `No products match “${searchText}” and the chosen filters.`;
    else if (isSearching) status = `No products match “${searchText}”.`;
    else status = "No products match the chosen filters.";
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        {/* Search comes first on phones. When there is room for both, the filters sit at the left
            and the search field at the right. row-reverse does this without moving search out of
            first place in the HTML, so it stays first in the tab order. */}
        <div className="flex flex-col gap-3 xl:flex-row-reverse xl:justify-between">
          {/* Full width on phones, 320px from sm up, so it does not stretch across the page. */}
          <SearchField
            id="product-search"
            label="Search products"
            value={search}
            onChange={changeSearch}
            className="w-full shrink-0 sm:w-80"
          />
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
          sort={sort}
          onSort={(column: SortColumn) => {
            setSort((current) => nextColumnSort(current, column, { canClear: false }) ?? current);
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
