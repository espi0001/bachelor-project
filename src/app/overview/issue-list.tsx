"use client";
/** The overview's products with image issues, shown like the product list, filtered by product status and sortable by name. */

import { useState, type ReactNode } from "react";
import { FilterSelect } from "@/components/filter-select";
import { NAME_SORT_LABEL, nextNameSort, sortByName, type NameSort } from "@/components/product-list/name-sort";
import { ProductList } from "@/components/product-list/product-list";
import { useProductPages } from "@/components/product-list/use-product-pages";
import { STATUS_FILTERS, STATUS_FILTER_LABEL, matchesStatus, type StatusFilter } from "@/lib/product-filters";
import type { Product } from "@/lib/shopify/products";

type IssueListProps = {
  /** Sorted by the server. Each card is rendered there, because ProductCard imports server-only code. Needs a key. */
  products: { title: string; status: Product["status"]; card: ReactNode }[];
};

export function IssueList({ products }: IssueListProps) {
  const [status, setStatus] = useState<StatusFilter>("all");
  // Null keeps the server's order (errors first), so a third click on the name brings it back.
  const [nameSort, setNameSort] = useState<NameSort | null>(null);
  const matches = sortByName(
    products.filter((product) => matchesStatus(product.status, status)),
    nameSort,
  );
  const pages = useProductPages(matches.length);

  // The sort is part of the status, because a screen reader does not always read a focused button's new label.
  const sortLabel = nameSort ? `sorted by product name ${NAME_SORT_LABEL[nameSort]}` : "errors first";

  const emptyMessage =
    status === "all"
      ? "No products have image issues."
      : `No ${STATUS_FILTER_LABEL[status].toLowerCase()} products have image issues.`;

  return (
    <>
      <ProductList
        id="issues"
        heading="Products with issues"
        headingAction={
          <FilterSelect
            label="Status"
            value={status}
            options={STATUS_FILTERS}
            optionLabels={STATUS_FILTER_LABEL}
            onChange={(nextStatus) => {
              setStatus(nextStatus);
              pages.resetPage();
            }}
          />
        }
        cards={matches.slice(pages.start, pages.end).map(({ card }) => card)}
        pages={pages}
        emptyMessage={emptyMessage}
        nameSort={nameSort}
        onNameSortClick={() => {
          setNameSort(nextNameSort(nameSort, { canClear: true }));
          pages.resetPage();
        }}
      />
      {/* Always in the page, so screen readers announce what a new filter or sort shows. */}
      <p role="status" className="sr-only">
        {matches.length > 0 ? `${pages.rangeLabel}, ${sortLabel}` : emptyMessage}
      </p>
    </>
  );
}
