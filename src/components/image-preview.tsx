'use client';
/** Wraps a small image in a button that opens it enlarged in a dialog, for a closer look before approving. */

import { useRef, type ReactNode } from "react";
import { CroppedImage } from "@/components/cropped-image";
import { Button } from "@/components/ui/button";
import type { CropArea } from "@/lib/source-image";
import { useCloseDialogWhenHidden } from "@/components/use-close-dialog-when-hidden";

const WHOLE_IMAGE: CropArea = { x: 0, y: 0, width: 1, height: 1 };
// The box the image is fitted into. It leaves room for the close button outside the image (48px above it on phones,
// diagonally out from its corner from sm up) and for the caption below it, so neither ends up off the screen.
const IMAGE_BOX_CLASSES = "h-[calc(100dvh-9rem)] w-[calc(100vw-2rem)] sm:w-[calc(100vw-8rem)]";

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
  useCloseDialogWhenHidden(dialogRef);
  // Outside the image, so it never covers it (a small image would be hidden behind it): on phones above its top right
  // corner, in line with its right edge, since there is no room beside it; from sm up diagonally out from the corner.
  // sm:bottom-auto, or top and bottom together would stretch the button. No hover fill: `!` because the secondary
  // variant's own hover class would otherwise compete with this one, and Tailwind does not resolve that by class order.
  const closeButton = (
    <Button
      variant="secondary"
      icon="close"
      aria-label="Close"
      onClick={() => dialogRef.current?.close()}
      className="absolute right-0 bottom-full mb-2 hover:bg-surface! sm:-top-12 sm:-right-12 sm:bottom-auto sm:mb-0"
    />
  );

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
        // open:flex, not flex: a plain display class would override the browser hiding the closed dialog. The caption
        // sits inside the image's box with the close button, so both stay against the image whatever its proportions.
        // The backdrop is the same dark colour in light and dark mode, so grey images stand out.
        className="h-dvh max-h-none w-screen max-w-none items-center justify-center bg-transparent p-4 backdrop:bg-black/80 open:flex"
      >
        {/* Always the cropped-image box, a whole image as a crop of all of it: the shown area is then fitted to the box
            from its proportions, not from the file's own size, so it is as large as fits on every screen, and the
            close button has the area's exact edges to sit against. The box lets clicks through, so a click on the
            empty space around the image still reaches the dialog and closes it; only the image itself catches them.
            Lazy by default, so nothing extra loads until the dialog is opened. */}
        <CroppedImage
          src={src}
          alt={alt}
          crop={crop ?? WHOLE_IMAGE}
          displaySize={1600}
          unoptimized={unoptimized}
          className={`pointer-events-none *:pointer-events-auto *:rounded-md ${IMAGE_BOX_CLASSES}`}
        >
          {closeButton}
          <p className="absolute inset-x-0 top-full mt-3 text-center typography-body-sm text-white">{alt}</p>
        </CroppedImage>
      </dialog>
    </>
  );
}
