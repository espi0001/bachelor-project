"use client";
/** The products table with a search field above it that filters the rows by product name (Figma "Search", 153:882). */

import { useRef, useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/icon";

type SearchableProductTableProps = {
  /** Each row is rendered on the server, because ProductRow imports server-only code. Needs a key. */
  products: { title: string; row: ReactNode }[];
};

function countLabel(count: number): string {
  return `${count} product${count === 1 ? "" : "s"}`;
}

export function SearchableProductTable({ products }: SearchableProductTableProps) {
  const [search, setSearch] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // Spaces around the text are ignored, so a field with only spaces shows every product.
  const searchText = search.trim();
  const normalizedSearch = searchText.toLowerCase();
  const matches = products.filter(({ title }) => title.toLowerCase().includes(normalizedSearch));
  const isSearching = searchText !== "";
  const hasMatches = matches.length > 0;

  let status = "";
  if (!hasMatches) status = `No products match “${searchText}”.`;
  else if (isSearching) status = `Showing ${matches.length} of ${countLabel(products.length)}`;

  return (
    <div className="flex flex-col gap-6">
      {/* Fills the row at every width. 16px text (typography-body) also keeps iOS from zooming in on focus. */}
      <div className="relative w-full">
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
          onChange={(event) => setSearch(event.target.value)}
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
              setSearch("");
              // The button disappears, so keyboard focus moves back to the field instead of being lost.
              inputRef.current?.focus();
            }}
            className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm text-secondary hover:bg-subtle hover:text-primary focus-ring dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100"
          >
            <Icon name="close" size="xs" />
          </button>
        )}
      </div>

      {hasMatches && (
        <div className="overflow-x-auto rounded-xl border border-black/10 dark:border-white/15">
          <table className="w-full text-left text-sm">
            <caption className="px-6 py-5 text-left text-lg font-semibold">
              {isSearching
                ? `${matches.length} of ${countLabel(products.length)}`
                : countLabel(products.length)}
            </caption>
            <thead className="bg-zinc-100 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400">
              <tr>
                <th scope="col" className="px-6 py-3 font-medium">Product</th>
                <th scope="col" className="px-6 py-3 font-medium">Images</th>
                <th scope="col" className="px-6 py-3 font-medium">Google</th>
                <th scope="col" className="px-6 py-3 font-medium">Meta</th>
                <th scope="col" className="px-6 py-3 font-medium">Issue</th>
                <th scope="col" className="px-6 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>{matches.map(({ row }) => row)}</tbody>
          </table>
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
