/** The size of a product image as the product page and the Fix dialog write it, e.g. "2000 × 2880 px". */

import type { ProductImage } from "@/lib/product";

export function imageSizeLabel(image: ProductImage): string {
  return image.width && image.height ? `${image.width} × ${image.height} px` : "Size unknown";
}
