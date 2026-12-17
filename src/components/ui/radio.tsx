'use client';
/** A radio button styled like Figma's Radio (726:2878): a filled circle with a white dot when chosen. */

import type { ComponentProps } from "react";

type RadioProps = Omit<ComponentProps<"input">, "type" | "onChange" | "className"> & {
  checked: boolean;
  /** Called when the user chooses this option. A radio cannot be unchosen by itself. */
  onSelect: () => void;
};

/** Only the circle. Put it in a `<label>`, or give it `aria-label`, so screen readers know what it chooses. */
export function Radio({ checked, onSelect, ...props }: RadioProps) {
  return (
    <span className="relative flex size-5 shrink-0">
      {/* A real radio, styled to match Figma, so arrow keys and screen readers work as usual. The border is darker
          than border-default for 3:1 contrast (WCAG 1.4.11), like Checkbox. */}
      <input
        {...props}
        type="radio"
        checked={checked}
        onChange={onSelect}
        className="peer size-5 cursor-pointer appearance-none rounded-full border border-zinc-500 bg-surface focus-ring checked:border-transparent checked:bg-brand disabled:cursor-not-allowed disabled:border-zinc-300 disabled:bg-subtle dark:border-zinc-400 dark:disabled:border-zinc-600"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 m-auto hidden size-2 rounded-full bg-white peer-checked:block"
      />
    </span>
  );
}
