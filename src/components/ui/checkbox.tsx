/**
 * A checkbox styled to match Figma. A real <input>, so keyboard and screen readers work as usual. Wrap it in a <label>.
 */

import type { ComponentProps } from "react";
import { Icon } from "@/components/ui/icon";

type CheckboxProps = Omit<ComponentProps<"input">, "type" | "className" | "onChange"> & {
  onCheckedChange: (checked: boolean) => void;
};

export function Checkbox({ onCheckedChange, ...props }: CheckboxProps) {
  return (
    <span className="relative flex size-5 shrink-0">
      {/* The border is darker than border-default, because a control's edge needs 3:1 contrast (WCAG 1.4.11). */}
      <input
        type="checkbox"
        onChange={(e) => onCheckedChange(e.currentTarget.checked)}
        className="peer size-5 cursor-pointer appearance-none rounded border border-zinc-500 bg-surface focus-ring checked:border-transparent checked:bg-brand disabled:cursor-not-allowed disabled:border-zinc-300 disabled:bg-subtle dark:border-zinc-400 dark:disabled:border-zinc-600"
        {...props}
      />
      <Icon
        name="checkbox-check"
        size="xs"
        className="pointer-events-none absolute inset-0 m-auto hidden text-on-brand peer-checked:block"
      />
    </span>
  );
}
