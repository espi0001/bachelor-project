'use client';
/**
 * Shows a source image fitted inside its box like object-contain: only the cropped area when the user cropped it, so
 * they see the part the AI got, otherwise the whole image.
 */

import Image from "next/image";
import { useState, type ReactNode } from "react";
import type { CropArea } from "@/lib/source-image";

export function CroppedImage({
  src,
  alt,
  crop,
  displaySize,
  unoptimized,
  className,
  children,
}: {
  src: string;
  alt: string;
  /** The area to show. Null or undefined shows the whole image. */
  crop?: CropArea | null;
  /** About how many pixels wide the box is shown, so the optimizer sends a file that stays sharp when zoomed in. */
  displaySize: number;
  unoptimized?: boolean;
  /** Size and look of the box. The image is centred in it. */
  className?: string;
  /** Only with a crop: positioned against the shown area's edges, and may reach outside it (e.g. a close button). Pass
   * a crop of the whole image to use it without cropping. */
  children?: ReactNode;
}) {
  // The image's own width over height, read once it has loaded, since it is not always known in advance.
  // Any resized copy from the optimizer keeps the proportions, so the ratio is right either way.
  const [imageRatio, setImageRatio] = useState<number | null>(null);

  if (!crop) {
    return (
      <Image
        src={src}
        alt={alt}
        width={displaySize}
        height={displaySize}
        unoptimized={unoptimized}
        className={`block object-contain ${className ?? ""}`}
      />
    );
  }

  const cropRatio = imageRatio ? (crop.width * imageRatio) / crop.height : 1;
  const requestSize = Math.min(2048, Math.round(displaySize / Math.min(crop.width, crop.height)));

  return (
    // A size container, so the window below can be as large as fits both the box's width and height.
    <div className={`flex items-center justify-center ${className ?? ""}`} style={{ containerType: "size" }}>
      {/* The window has the cropped area's proportions. Only its inner layer clips the image, so children can reach
          outside the window. Only the image is hidden until the proportions are known, so it does not jump; children
          stay visible meanwhile, and also if the image never loads (e.g. an expired link). */}
      <div
        className="relative"
        style={{ width: `min(100cqw, 100cqh * ${cropRatio})`, aspectRatio: cropRatio }}
      >
        <div className={`absolute inset-0 overflow-hidden rounded-[inherit] ${imageRatio ? "" : "invisible"}`}>
          {/* The whole image, scaled and moved so only the cropped area falls inside the window. */}
          <Image
            src={src}
            alt={alt}
            width={requestSize}
            height={requestSize}
            unoptimized={unoptimized}
            onLoad={(e) => setImageRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
            className="absolute max-w-none"
            style={{
              width: `${100 / crop.width}%`,
              height: `${100 / crop.height}%`,
              left: `${(-crop.x / crop.width) * 100}%`,
              top: `${(-crop.y / crop.height) * 100}%`,
            }}
          />
        </div>
        {children}
      </div>
    </div>
  );
}
