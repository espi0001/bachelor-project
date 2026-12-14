'use client';
/** One-click fix on an extra image that shows only the product: makes it the product's main image in Instant. */

import { Button } from "@/components/ui/button";
import { useChooseMainImage } from "./use-choose-main-image";

type MakeMainImageButtonProps = {
  productId: string;
  imageId: string;
  /** Id of the image's caption, so a screen reader hears which image the button is for. */
  describedBy: string;
};

export function MakeMainImageButton({ productId, imageId, describedBy }: MakeMainImageButtonProps) {
  const { choose, isPending, error } = useChooseMainImage(productId);

  return (
    <div className="flex flex-col gap-1">
      <Button variant="secondary" onClick={() => choose(imageId)} disabled={isPending} aria-describedby={describedBy}>
        {isPending ? "Setting…" : "Make main image"}
      </Button>
      {error && (
        <p role="alert" className="typography-caption-sm text-error">
          {error}
        </p>
      )}
    </div>
  );
}
