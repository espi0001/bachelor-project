/** A product's first image as a 100px square, or a grey placeholder when it has none. */

import Image from "next/image";
import type { Product } from "@/lib/shopify/products";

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
      // Twice the shown width (100px): object-cover crops wide images to the square, so the
      // shown width alone would be scaled up and blurry.
      sizes="200px"
      className="size-25 shrink-0 rounded-md border border-black/10 object-cover dark:border-white/15"
    />
  ) : (
    // No images yet: grey placeholder, as in the design.
    <div
      aria-hidden="true"
      className="size-25 shrink-0 rounded-md bg-zinc-100 dark:bg-zinc-800"
    />
  );
}
