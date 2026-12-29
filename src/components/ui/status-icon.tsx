/**
 * A small round status icon from Figma (Status icon 579:2097, 579:2099, 579:2101), e.g. in front of a requirement.
 * Shows OK, Error, Warning, Not checked or Can't check with a glyph and a screen-reader label.
 */

export const STATUS_ICON_VARIANTS = ["success", "error", "warning", "not-checked", "cannot-check"] as const;
export type StatusIconVariant = (typeof STATUS_ICON_VARIANTS)[number];

// The glyph is a text layer in Figma, like in Badge. `srLabel` gives screen readers the status that sighted users
// read from colour and glyph (WCAG 1.4.1). Not checked and Can't check have no Figma variant yet, so they use the neutral tokens.
const VARIANTS: Record<StatusIconVariant, { classes: string; glyph: string; srLabel: string }> = {
  success: { classes: "bg-success text-success", glyph: "✓", srLabel: "OK:" },
  error: { classes: "bg-error text-error", glyph: "✕", srLabel: "Error:" },
  warning: { classes: "bg-warning text-warning", glyph: "!", srLabel: "Warning:" },
  "not-checked": { classes: "bg-subtle text-secondary", glyph: "?", srLabel: "Not checked:" },
  "cannot-check": { classes: "bg-subtle text-secondary", glyph: "–", srLabel: "Can't check:" },
};

export function StatusIcon({ variant }: { variant: StatusIconVariant }) {
  const { classes, glyph, srLabel } = VARIANTS[variant];

  return (
    <span
      className={`inline-flex size-[18px] shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${classes}`}
    >
      <span aria-hidden="true">{glyph}</span>
      <span className="sr-only">{srLabel}</span>
    </span>
  );
}
