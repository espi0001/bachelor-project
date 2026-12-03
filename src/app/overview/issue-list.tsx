"use client";
/** The overview's products with image issues, shown like the product list and filtered by product status. */

import { useState, type ReactNode } from "react";
import { FilterSelect } from "@/components/filter-select";
import { ProductList } from "@/components/product-list/product-list";
import { useProductPages } from "@/components/product-list/use-product-pages";
import { STATUS_FILTERS, STATUS_FILTER_LABEL, matchesStatus, type StatusFilter } from "@/lib/product-filters";
import type { Product } from "@/lib/shopify/products";

type IssueListProps = {
  /** Sorted by the server. Each card is rendered there, because ProductCard imports server-only code. Needs a key. */
  products: { status: Product["status"]; card: ReactNode }[];
};

export function IssueList({ products }: IssueListProps) {
  const [status, setStatus] = useState<StatusFilter>("all");
  const matches = products.filter((product) => matchesStatus(product.status, status));
  const pages = useProductPages(matches.length);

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
      />
      {/* Always in the page, so screen readers announce what a new filter shows. */}
      <p role="status" className="sr-only">
        {matches.length > 0 ? pages.rangeLabel : emptyMessage}
      </p>
    </>
  );
}
