/**
 * Marks a source image's focus area on top of the whole image: the rest of the image is darkened and the area gets a
 * dashed frame, so the user sees the image is not cropped, only the part the AI looks at is marked.
 */

import { areaStyle, type CropArea } from "@/lib/source-image";

/**
 * Place it in a `relative` box that covers exactly the image, so the darkening stops at the image's edges.
 * Hidden from screen readers: the text near it says a focus area is set.
 */
export function FocusFrame({ area }: { area: CropArea }) {
  return (
    // overflow-hidden keeps the darkening shadow to the image. rounded-[inherit] follows the image's rounded corners.
    <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
      <span
        className="absolute rounded-sm border-[1.5px] border-dashed border-instant-blue shadow-[0_0_0_9999px] shadow-zinc-950/50 dark:border-blue-400"
        style={areaStyle(area)}
      />
    </span>
  );
}
