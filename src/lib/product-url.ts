/** Builds a product page URL from the product's name and id, and reads the id back from that URL. */

import { productUrlId } from "@/lib/shopify/products";

// The id is the last 36 characters of the URL part. Names are not unique and can change, so the name is only there
// for people to read, and the page finds the product by the id.
const TRAILING_UUID_PATTERN = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

// Letters that NFKD does not split into a base letter and an accent, spelled the Danish way.
const LETTER_REPLACEMENTS: Record<string, string> = { æ: "ae", ø: "oe", å: "aa", ß: "ss" };

const MAX_SLUG_LENGTH = 60;

/** "Blå uldtrøje (XL)" → "blaa-uldtroeje-xl". Empty when the name has no letters or digits. */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[æøåß]/g, (letter) => LETTER_REPLACEMENTS[letter])
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/^-+|-+$/g, "");
}

/** The URL part of a product page: "blaa-uldtroeje-{id}", or only the id when the name has nothing to slugify. */
export function productSlug(productId: string, title: string): string {
  const slug = slugify(title);
  const id = productUrlId(productId);
  return slug ? `${slug}-${id}` : id;
}

/** The link to a product's page. */
export function productHref(productId: string, title: string): string {
  return `/products/${productSlug(productId, title)}`;
}

/** The product id at the end of a product page's URL part, or null when there is none. */
export function productIdFromSlug(urlSlug: string): string | null {
  return TRAILING_UUID_PATTERN.exec(urlSlug)?.[1] ?? null;
}
