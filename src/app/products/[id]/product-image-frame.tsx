/** A product image in a square frame with the whole image visible, as the product page and the Fix dialog show it. */

import Image from "next/image";
import type { ProductImage } from "@/lib/product";

type ProductImageFrameProps = {
  image: ProductImage;
  /** Used when the image has no alt text in Instant. */
  fallbackAlt: string;
  /** The rendered width in px, so next/image loads a fitting size. */
  size: number;
  /** The main image gets a thicker border, so it stands out from the extras. */
  isMain?: boolean;
};

export function ProductImageFrame({ image, fallbackAlt, size, isMain = false }: ProductImageFrameProps) {
  return (
    <Image
      src={image.url}
      alt={image.altText ?? fallbackAlt}
      width={size}
      height={size}
      className={[
        "aspect-square w-full rounded-md border-default bg-subtle object-contain dark:border-white/15",
        isMain ? "border-2" : "border",
      ].join(" ")}
    />
  );
}
