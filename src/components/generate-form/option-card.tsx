/**
 * A bordered row under a checked image type in the generate dialog: a picture, a caption, a value and an action.
 * Used for the source image and the visual tone of voice, so every input the image uses looks and changes the same way.
 */

import type { ReactNode } from "react";

export function OptionCard({
  visual,
  caption,
  captionId,
  value,
  action,
}: {
  /** A thumbnail or icon tile, sized `size-10 sm:size-17.5` to line up with the other cards. */
  visual: ReactNode;
  /** What the value is, e.g. "Source image". */
  caption: string;
  /** Lets the action point at the caption with aria-describedby. */
  captionId?: string;
  value: string;
  /** A Button or ButtonLink, e.g. "Change". */
  action: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-default p-3 sm:ml-8 sm:gap-4">
      {/* No indent and a smaller visual on mobile, so the label and action fit next to each other. */}
      {visual}
      <div className="min-w-0 flex-1">
        {/* Hidden on mobile, where it wraps and squeezes the action; the visual and value say enough. */}
        <p id={captionId} className="typography-body-sm text-secondary max-sm:hidden">
          {caption}
        </p>
        <p className="typography-label text-primary">{value}</p>
      </div>
      {action}
    </div>
  );
}
