'use client';
/** A checkbox styled like Figma's Checkbox (153:593), with an optional "some selected" state shown as a dash. */

import type { ComponentProps } from "react";
import { Icon } from "@/components/ui/icon";

type CheckboxProps = Omit<ComponentProps<"input">, "type" | "onChange" | "className"> & {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** True when only some of the items this checkbox controls are selected, e.g. some images of a product. */
  indeterminate?: boolean;
};

/** Only the box. Put it in a `<label>`, or give it `aria-label`, so screen readers know what it selects. */
export function Checkbox({ checked, onCheckedChange, indeterminate = false, ...props }: CheckboxProps) {
  return (
    <span className="relative flex size-5 shrink-0">
      {/* A real checkbox, styled to match Figma, so keyboard and screen readers work as usual.
          The border is darker than border-default, because a control's edge needs 3:1 contrast (WCAG 1.4.11).
          `indeterminate` only exists as a DOM property, so it is set through the ref; screen readers then say "mixed". */}
      <input
        {...props}
        ref={(input) => {
          if (input) input.indeterminate = indeterminate;
        }}
        type="checkbox"
        checked={checked}
        onChange={(e) => onCheckedChange(e.currentTarget.checked)}
        className="peer size-5 cursor-pointer appearance-none rounded border border-zinc-500 bg-surface focus-ring checked:border-transparent checked:bg-brand indeterminate:border-transparent indeterminate:bg-brand disabled:cursor-not-allowed disabled:border-zinc-300 disabled:bg-subtle dark:border-zinc-400 dark:disabled:border-zinc-600"
      />
      <Icon
        name={indeterminate ? "checkbox-minus" : "checkbox-check"}
        size="xs"
        className="pointer-events-none absolute inset-0 m-auto hidden text-on-brand peer-checked:block peer-indeterminate:block"
      />
    </span>
  );
}
