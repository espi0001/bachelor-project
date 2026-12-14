/**
 * Shown by the main image when it does not clearly show the product: says in plain words what Google wants and where
 * to fix it (the "Improve images" menu).
 */

export function MainImageCallout() {
  return (
    <div className="flex flex-col gap-1 rounded-lg bg-warning p-4">
      {/* bg-warning stays light in dark mode, so the text keeps its light-mode colours here. */}
      {/* The glyph, not only the amber colour, marks it as a warning (WCAG 1.4.1). */}
      <p className="flex items-start gap-2 typography-label text-warning">
        <span aria-hidden="true">!</span>
        <span>
          <span className="sr-only">Warning: </span>
          The main image should show only the product
        </span>
      </p>
      <p className="pl-4 typography-body-sm text-primary">
        Google may reject it. Use a photo of only the product, e.g. on a plain background.
      </p>
      <p className="pl-4 typography-body-sm text-primary">
        Use <strong>Improve images</strong> at the top of the page to choose another main image.
      </p>
    </div>
  );
}
