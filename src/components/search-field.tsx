'use client';
/** A search field with a search icon and a clear button (Figma "Search field"). Used on the products and approval pages. */

import { useRef } from "react";
import { Icon } from "@/components/ui/icon";

type SearchFieldProps = {
  /** Links the hidden label to the field, so it must be unique on the page. */
  id: string;
  /** Read by screen readers and shown as the placeholder, e.g. "Search products". */
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Sets the width on the wrapper, which differs per page. */
  className?: string;
};

export function SearchField({ id, label, value, onChange, className }: SearchFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className={["relative", className].filter(Boolean).join(" ")}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Icon
        name="search"
        size="xs"
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-secondary dark:text-zinc-400"
      />
      {/* The 1px border is part of Figma's 12/10 padding, so the padding is 1px less on those sides.
          16px text (typography-body) also keeps iOS from zooming in on focus. */}
      <input
        ref={inputRef}
        id={id}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={label}
        autoComplete="off"
        className="w-full rounded-md border border-default bg-surface py-2.25 pl-9 pr-11 [&::-webkit-search-cancel-button]:hidden typography-body text-primary placeholder:text-secondary hover:border-zinc-400 focus-ring dark:border-white/15 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-400 dark:hover:border-white/30"
      />
      {/* Our own clear button, because the browser's built-in one cannot be reached with Tab. */}
      {value !== "" && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            onChange("");
            // The button disappears, so keyboard focus moves back to the field instead of being lost.
            inputRef.current?.focus();
          }}
          className="absolute right-1.5 top-1/2 flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-sm text-secondary hover:bg-subtle hover:text-primary focus-ring dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100"
        >
          <Icon name="close" size="xs" />
        </button>
      )}
    </div>
  );
}
