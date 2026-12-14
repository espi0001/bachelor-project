/** A product's first image as a 100px square, or a grey placeholder when it has none. */

import Image from "next/image";
import type { Product } from "@/lib/product";

type ProductThumbnailProps = {
  product: Product;
  /** Defaults to the image's alt text. Pass "" when the image is decorative. */
  alt?: string;
};

export function ProductThumbnail({ product, alt }: ProductThumbnailProps) {
  const thumbnail = product.images[0];

  return thumbnail ? (
    <Image
      src={thumbnail.url}
      alt={alt ?? thumbnail.altText ?? product.title}
      width={100}
      height={100}
      // object-contain fits the whole image inside the square, so it is never wider than 100px.
      sizes="100px"
      className="size-25 shrink-0 rounded-md border border-black/10 object-contain dark:border-white/15"
    />
  ) : (
    // No images yet: grey placeholder, as in the design.
    <div
      aria-hidden="true"
      className="size-25 shrink-0 rounded-md bg-zinc-100 dark:bg-zinc-800"
    />
  );
}
