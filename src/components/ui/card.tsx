/** The white box with a border that sections, panels and cards sit in. Padding and layout come from `className`. */

import type { ComponentPropsWithoutRef } from "react";

type CardProps = ComponentPropsWithoutRef<"div"> & {
  /** The element to render. Use section or article when the card has its own heading. */
  as?: "div" | "section" | "article";
};

export function Card({ as: Element = "div", className = "", ...props }: CardProps) {
  return (
    <Element
      className={`rounded-lg border border-default bg-surface dark:border-white/15 dark:bg-zinc-950 dark:dark-surface ${className}`}
      {...props}
    />
  );
}
