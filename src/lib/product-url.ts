/** Builds a product page URL from the product's name and id, and reads the id back from that URL. */

import { INSTANT_PRODUCT_ID_LENGTH, isInstantProductId } from "@/lib/instant/product-id";

// Letters that NFKD does not split into a base letter and an accent, spelled the Danish way.
const LETTER_REPLACEMENTS: Record<string, string> = { æ: "ae", ø: "oe", å: "aa", ß: "ss" };

const MAX_SLUG_LENGTH = 60;

/** "Blå uldtrøje (XL)" → "blaa-uldtroeje-xl". Empty when the name has no letters or digits. */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[æøåß]/g, (letter) => LETTER_REPLACEMENTS[letter])
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/^-+|-+$/g, "");
}

/** The link to a product's page: "/products/blaa-uldtroeje-{id}", or only the id when the name has nothing to slugify. */
export function productHref(productId: string, title: string): string {
  const slug = slugify(title);
  return `/products/${slug ? `${slug}-${productId}` : productId}`;
}

/**
 * The product id at the end of a product page's URL part, or null when there is none. Names are not unique and can
 * change, so the name is only there for people to read, and the page finds the product by the id.
 */
export function productIdFromSlug(urlSlug: string): string | null {
  const id = urlSlug.slice(-INSTANT_PRODUCT_ID_LENGTH);
  return isInstantProductId(id) ? id : null;
}
