/**
 * Shown by the main image when it does not clearly show the product: says in plain words what Google wants and opens
 * the fix right there, where the user already looks.
 */

import { MainImageFixDialog, type MainImageFix } from "./main-image-fix-dialog";

export function MainImageCallout(props: MainImageFix) {
  const hasCandidates = props.candidates.length > 0;

  return (
    <div className="flex flex-col gap-3 rounded-lg bg-warning p-4">
      <div className="flex flex-col gap-1">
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
          Google shows this image first and may reject it when the product is in a scene. Use a photo of the product
          alone, e.g. on a plain background.
        </p>
        {hasCandidates && (
          <p className="pl-4 typography-body-sm text-primary">
            {props.candidates.length === 1 ? "One of your extra images works." : "Some of your extra images work."}{" "}
            They are marked below.
          </p>
        )}
      </div>
      <div className="pl-4">
        <MainImageFixDialog {...props} triggerLabel={hasCandidates ? "Choose another main image" : "See how to fix"} />
      </div>
    </div>
  );
}
