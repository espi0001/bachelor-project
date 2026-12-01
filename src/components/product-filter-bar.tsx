"use client";
/** The product filters as a row of dropdowns. Used above the products table; the caller owns the chosen filters. */

import type { Ref } from "react";
import { FILTER_LABEL, STATUS_FILTERS } from "@/app/overview/overview-query";
import { FilterSelect } from "@/components/filter-select";
import {
  ISSUE_FILTERS,
  ISSUE_FILTER_LABEL,
  ISSUE_TYPE_FILTERS,
  ISSUE_TYPE_FILTER_LABEL,
  type ProductFilters,
} from "@/lib/product-filters";

type ProductFilterBarProps = {
  filters: ProductFilters;
  onChange: (filters: ProductFilters) => void;
  /** The first dropdown, so the caller can move focus there. */
  firstFilterRef?: Ref<HTMLSelectElement>;
};

export function ProductFilterBar({ filters, onChange, firstFilterRef }: ProductFilterBarProps) {
  return (
    // Stacked on phones, side by side from sm up.
    <div role="group" aria-label="Filter products" className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
      <FilterSelect
        ref={firstFilterRef}
        label="Issues"
        value={filters.issues}
        options={ISSUE_FILTERS}
        optionLabels={ISSUE_FILTER_LABEL}
        onChange={(issues) => onChange({ ...filters, issues })}
      />
      <FilterSelect
        label="Issue type"
        value={filters.issueType}
        options={ISSUE_TYPE_FILTERS}
        optionLabels={ISSUE_TYPE_FILTER_LABEL}
        onChange={(issueType) => onChange({ ...filters, issueType })}
      />
      <FilterSelect
        label="Status"
        value={filters.status}
        options={STATUS_FILTERS}
        optionLabels={FILTER_LABEL}
        onChange={(status) => onChange({ ...filters, status })}
      />
    </div>
  );
}
