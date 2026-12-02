"use client";
/** Splits a product list into pages: the current page, products per page, and the range label shown below the list. */

import { useState } from "react";
import { PAGE_SIZES, type PageSize } from "./product-pagination";

/** 1250 → "1,250". The locale is fixed, so the server and the browser write the same text. */
export function formatNumber(value: number): string {
  return value.toLocaleString("en-US");
}

export function countLabel(count: number): string {
  return `${formatNumber(count)} product${count === 1 ? "" : "s"}`;
}

export type ProductPages = ReturnType<typeof useProductPages>;

export function useProductPages(itemCount: number) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(PAGE_SIZES[0]);

  // Clamped, because the list can get shorter than the page the user was on.
  const pageCount = Math.max(1, Math.ceil(itemCount / pageSize));
  const currentPage = Math.min(page, pageCount);
  const start = (currentPage - 1) * pageSize;
  const end = Math.min(start + pageSize, itemCount);

  return {
    currentPage,
    pageCount,
    pageSize,
    start,
    end,
    rangeLabel: `Showing ${formatNumber(start + 1)} to ${formatNumber(end)} of ${countLabel(itemCount)}`,
    /** Call when the search or a filter changes, so the user starts on the first page of the new list. */
    resetPage() {
      setPage(1);
    },
    changePage(nextPage: number) {
      setPage(nextPage);
    },
    changePageSize(nextSize: PageSize) {
      setPageSize(nextSize);
      // Stays on the page that has the first product the user was looking at.
      setPage(Math.floor(start / nextSize) + 1);
    },
  };
}
