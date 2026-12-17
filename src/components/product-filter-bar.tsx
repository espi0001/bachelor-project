"use client";
/** The product filters as a row of dropdowns. Used above the product list; the caller owns the chosen filters. */

import type { Ref } from "react";
import { FilterSelect } from "@/components/filter-select";
import {
  IMAGE_STATUS_FILTERS,
  IMAGE_STATUS_FILTER_LABEL,
  ISSUE_FILTERS,
  ISSUE_FILTER_LABEL,
  SHOP_STATUS_FILTERS,
  SHOP_STATUS_FILTER_LABEL,
  type ProductFilters,
} from "@/lib/product-filters";

type ProductFilterBarProps = {
  filters: ProductFilters;
  onChange: (filters: ProductFilters) => void;
  /** The first dropdown, so the caller can move focus there. */
  firstFilterRef?: Ref<HTMLSelectElement>;
};

// The first two names match the list's columns, so a value seen in the list can be found in a filter.
export function ProductFilterBar({
  filters,
  onChange,
  firstFilterRef,
}: ProductFilterBarProps) {
  return (
    // Stacked on phones, side by side from sm up.
    <div
      role="group"
      aria-label="Filter products"
      className="flex flex-col gap-3 sm:flex-row sm:flex-wrap"
    >
      <FilterSelect
        ref={firstFilterRef}
        label="Image status"
        value={filters.imageStatus}
        options={IMAGE_STATUS_FILTERS}
        optionLabels={IMAGE_STATUS_FILTER_LABEL}
        onChange={(imageStatus) => onChange({ ...filters, imageStatus })}
      />
      <FilterSelect
        label="Issue"
        value={filters.issue}
        options={ISSUE_FILTERS}
        optionLabels={ISSUE_FILTER_LABEL}
        onChange={(issue) => onChange({ ...filters, issue })}
      />
      <FilterSelect
        label="Shop status"
        value={filters.shopStatus}
        options={SHOP_STATUS_FILTERS}
        optionLabels={SHOP_STATUS_FILTER_LABEL}
        onChange={(shopStatus) => onChange({ ...filters, shopStatus })}
      />
    </div>
  );
}
