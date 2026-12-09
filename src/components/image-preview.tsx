'use client';
/** Wraps a small image in a button that opens it enlarged in a dialog, for a closer look before approving. */

import { useRef, type ReactNode } from "react";
import Image from "next/image";
import { CroppedImage } from "@/components/cropped-image";
import { Button } from "@/components/ui/button";
import type { CropArea } from "@/lib/source-image";

type ImagePreviewProps = {
  /** The small image shown on the page. It becomes the button's content. */
  children: ReactNode;
  src: string;
  /** Used as the enlarged image's alt text, its caption, and in the button's label ("Enlarge …"). */
  alt: string;
  /** Same as on next/image. Pass true for signed links, which expire and must not be cached by the optimizer. */
  unoptimized?: boolean;
  /** When set, the enlarged image also shows only this part, like the small one. */
  crop?: CropArea | null;
  /** Size and layout of the button, which takes the small image's place in the layout. */
  className?: string;
};

export function ImagePreview({ children, src, alt, unoptimized = false, crop, className }: ImagePreviewProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  return (
    <>
      <button
        type="button"
        aria-label={`Enlarge ${alt.charAt(0).toLowerCase()}${alt.slice(1)}`}
        aria-haspopup="dialog"
        onClick={() => dialogRef.current?.showModal()}
        className={`cursor-zoom-in rounded-md focus-ring ${className ?? ""}`}
      >
        {children}
      </button>

      {/* Native <dialog> with showModal(): Escape, focus trapping and returning focus come from the browser, and it
          stacks above the generate dialog when opened from inside it. The dialog fills the screen and is transparent,
          so a click on it, and not on the image, caption or close button, is a click outside the image. */}
      <dialog
        ref={dialogRef}
        aria-label={alt}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialogRef.current?.close();
        }}
        // max-h/max-w-none: the browser's own dialog styles keep a margin to the window edge.
        // open:flex, not flex: a plain display class would override the browser hiding the closed dialog.
        // The backdrop is the same dark colour in light and dark mode, so grey images stand out.
        className="h-dvh max-h-none w-screen max-w-none flex-col items-center justify-center gap-3 bg-transparent p-4 backdrop:bg-black/80 open:flex"
      >
        <div className="flex w-full max-w-[90vw] justify-end">
          {/* No hover fill on this button. `!` because the secondary variant's own hover class would otherwise compete
              with this one, and Tailwind does not resolve that by class order. */}
          <Button
            variant="secondary"
            icon="close"
            aria-label="Close"
            onClick={() => dialogRef.current?.close()}
            className="hover:bg-surface!"
          />
        </div>
        {/* Full size, unlike the small image: sizes="90vw" makes the optimizer send a large enough file. Lazy by
            default, so nothing extra loads until the dialog is opened. */}
        {crop ? (
          // A fixed box the cropped area is fitted into, since its size is only known once the image has loaded. The
          // box lets clicks through, so a click on the empty space around the image still reaches the dialog and
          // closes it; only the image itself catches them.
          <CroppedImage
            src={src}
            alt={alt}
            crop={crop}
            displaySize={1600}
            unoptimized={unoptimized}
            className="pointer-events-none h-[80dvh] w-[90vw] *:pointer-events-auto *:rounded-md"
          />
        ) : (
          <Image
            src={src}
            alt={alt}
            width={1600}
            height={1600}
            sizes="90vw"
            unoptimized={unoptimized}
            className="h-auto max-h-[80dvh] w-auto max-w-[90vw] rounded-md object-contain"
          />
        )}
        <p className="typography-body-sm text-white">{alt}</p>
      </dialog>
    </>
  );
}
