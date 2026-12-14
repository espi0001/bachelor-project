/**
 * A badge from Figma (Badge/Success 153:576, Badge/Error 153:579, Badge/Warning 153:582, Badge · Cropped 572:2600).
 * Shows a short status, e.g. whether an image meets the requirements, or a short fact, e.g. that a source image has a focus area.
 */

import type { ReactNode } from "react";

export const BADGE_VARIANTS = ["success", "error", "warning", "info"] as const;
export type BadgeVariant = (typeof BADGE_VARIANTS)[number];

// The glyph is a text layer in Figma, not an icon, so it takes the font's size and colour.
// `srLabel` gives screen readers the status that sighted users read from colour and glyph
// (WCAG 1.4.1: colour must not be the only way to tell the variants apart).
const VARIANTS: Record<
  BadgeVariant,
  { classes: string; glyph: string | null; srLabel: string }
> = {
  success: { classes: "bg-success text-success", glyph: "✓", srLabel: "Success:" },
  error: { classes: "bg-error text-error", glyph: "✕", srLabel: "Error:" },
  warning: { classes: "bg-warning text-warning", glyph: "!", srLabel: "Warning:" },
  // A neutral fact, not a status, e.g. "Focus set" on a source image (Badge · Cropped 572:2600). No glyph in the design.
  info: { classes: "bg-info text-info", glyph: null, srLabel: "Info:" },
};

type BadgeProps = {
  variant: BadgeVariant;
  children: ReactNode;
};

export function Badge({ variant, children }: BadgeProps) {
  const { classes, glyph, srLabel } = VARIANTS[variant];

  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md py-1 pr-2.5 pl-2 typography-label-sm ${classes}`}
    >
      {glyph && <span aria-hidden="true">{glyph}</span>}
      <span className="sr-only">{srLabel}</span>
      {children}
    </span>
  );
}
