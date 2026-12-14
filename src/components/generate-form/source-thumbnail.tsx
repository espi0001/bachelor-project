'use client';
/**
 * A small square thumbnail of a source image in the generate dialog. It always shows the whole image, with the rest of
 * the image darkened around the focus area when the user set one.
 */

import Image from "next/image";
import { useState } from "react";
import { FocusFrame } from "@/components/generate-form/focus-frame";
import { areaStyle, imageBoxInSquare, type CropArea } from "@/lib/source-image";

/** What the dialog shows about a type's source image. */
export type SourcePreview = {
  url: string;
  /** "From the product" or "From device", with the focus note when one is set (see withFocusNote in @/lib/source-image). */
  label: string;
  /** True for a blob: link to a file on the device, which the image optimizer cannot fetch. */
  isLocal: boolean;
  /** The area the AI uses, or undefined for the whole image. */
  crop?: CropArea;
};

/**
 * Empty alt: the text next to the thumbnail says what the image is. `className` sets the size.
 * The whole image, not only the focus area: user tests showed that showing only the area made people think the
 * product image had been cropped. The box stays square and rounded with or without a focus area.
 */
export function SourceThumbnail({ source, className }: { source: SourcePreview | null; className: string }) {
  // The image's width over height, read once it has loaded, so the focus frame can be placed on the fitted image.
  // Kept with its url: the same thumbnail is reused when the user picks another image, and the old ratio must not
  // place the frame on the new one.
  const [loaded, setLoaded] = useState<{ url: string; ratio: number } | null>(null);
  const imageRatio = source && loaded?.url === source.url ? loaded.ratio : null;

  if (!source) return <div aria-hidden="true" className={`shrink-0 rounded-md bg-subtle ${className}`} />;
  return (
    // overflow-hidden keeps the darkening inside the rounded corners.
    <div className={`relative shrink-0 overflow-hidden rounded-md bg-subtle ${className}`}>
      <Image
        src={source.url}
        alt=""
        width={112}
        height={112}
        unoptimized={source.isLocal}
        onLoad={(e) =>
          setLoaded({ url: source.url, ratio: e.currentTarget.naturalWidth / e.currentTarget.naturalHeight })
        }
        className="block size-full object-contain"
      />
      {source.crop && imageRatio && (
        // A box over exactly the fitted image, so the darkening does not cover the empty parts of the square.
        <span className="absolute" style={areaStyle(imageBoxInSquare(imageRatio))}>
          <FocusFrame area={source.crop} />
        </span>
      )}
    </div>
  );
}
