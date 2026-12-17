"use client";
/** A dropdown that shows its name and chosen value on one button, e.g. "Shop status: Any" (Figma "Toolbar", 153:881). */

import type { Ref } from "react";
import { Icon } from "@/components/ui/icon";

type FilterSelectProps<T extends string> = {
  label: string;
  value: T;
  options: readonly T[];
  optionLabels: Record<T, string>;
  /** The caller decides where the value lives, e.g. in state or in the URL. */
  onChange: (value: T) => void;
  ref?: Ref<HTMLSelectElement>;
};

export function FilterSelect<T extends string>({
  label,
  value,
  options,
  optionLabels,
  onChange,
  ref,
}: FilterSelectProps<T>) {
  return (
    <div className="relative flex items-center justify-between gap-2 rounded-md border border-default bg-surface px-3.75 py-2.25 typography-label text-primary shadow-sm hover:bg-zinc-100 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-instant-blue dark:border-white/15 dark:bg-zinc-950 dark:text-zinc-100 dark:hover:bg-zinc-900 dark:has-focus-visible:outline-blue-400">
      <span aria-hidden="true" className="whitespace-nowrap">
        {label}: {optionLabels[value]}
      </span>
      <Icon name="chevron-down" size="xs" className="text-secondary dark:text-zinc-400" />
      {/* A native select for keyboard and screen readers, invisible on top of the text, because
          a select cannot show "Shop status: Any" while its list only says "Any". */}
      <select
        ref={ref}
        aria-label={label}
        value={value}
        onChange={(event) => {
          const next = options.find((option) => option === event.target.value);
          if (next !== undefined) onChange(next);
        }}
        className="absolute inset-0 size-full cursor-pointer appearance-none text-base opacity-0"
      >
        {options.map((option) => (
          // The browser draws the open list, so dark mode needs its colours set here.
          <option key={option} value={option} className="dark:bg-zinc-950 dark:text-zinc-100">
            {optionLabels[option]}
          </option>
        ))}
      </select>
    </div>
  );
}
