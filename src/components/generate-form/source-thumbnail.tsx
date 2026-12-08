/**
 * A small square thumbnail of a type's source image in the generate dialog. A cropped source shows only the cropped
 * area, so the user sees what the AI gets.
 */

import Image from "next/image";
import { CroppedImage } from "@/components/cropped-image";
import type { CropArea } from "@/lib/source-image";

/** What the dialog shows about a type's source image. */
export type SourcePreview = {
  url: string;
  /** "From Shopify" or "From device", plus " · cropped" when cropped. */
  label: string;
  /** True for a blob: link to a file on the device, which the image optimizer cannot fetch. */
  isLocal: boolean;
  /** The area the AI uses, or undefined for the whole image. */
  crop?: CropArea;
};

/** Empty alt: the text next to the thumbnail says what the image is. `className` sets the size. */
export function SourceThumbnail({ source, className }: { source: SourcePreview | null; className: string }) {
  if (!source) return <div aria-hidden="true" className={`shrink-0 rounded-md bg-subtle ${className}`} />;

  if (source.crop) {
    return (
      <CroppedImage
        src={source.url}
        alt=""
        crop={source.crop}
        displaySize={56}
        unoptimized={source.isLocal}
        className={`shrink-0 rounded-md bg-subtle ${className}`}
      />
    );
  }

  return (
    <Image
      src={source.url}
      alt=""
      width={56}
      height={56}
      unoptimized={source.isLocal}
      className={`shrink-0 rounded-md bg-subtle object-contain ${className}`}
    />
  );
}
