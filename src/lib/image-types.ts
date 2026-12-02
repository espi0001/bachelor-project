/**
 * The image types a user can generate, with their names and which products they fit. Shared by the generate dialog and the server.
 */

// The ids are saved in generated_image.type, so do not rename one that has been used.
export const IMAGE_TYPES = ["packshot", "onModel", "lifestyleImage"] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];

export const IMAGE_TYPE_LABELS: Record<ImageType, string> = {
  packshot: "Packshot",
  onModel: "On model",
  lifestyleImage: "Lifestyle",
};

/** How an image's alt text starts ("… of <product>"). The labels above do not read well in a sentence. */
export const IMAGE_TYPE_ALT_TEXTS: Record<ImageType, string> = {
  packshot: "Packshot",
  onModel: "On-model image",
  lifestyleImage: "Lifestyle image",
};

const APPAREL_IMAGE_TYPES: readonly ImageType[] = ["packshot", "onModel", "lifestyleImage"];
const OTHER_IMAGE_TYPES: readonly ImageType[] = ["packshot", "lifestyleImage"];

/**
 * "Apparel & Accessories" in Shopify's Standard Product Taxonomy: clothing, clothing accessories (caps,
 * scarves), shoes, bags and jewellery. Subcategories add "-<n>" to the ID, e.g. ".../aa-2-17-1".
 */
const APPAREL_CATEGORY_ID = "gid://shopify/TaxonomyCategory/aa";

/** True if the product is something a person wears or carries, so it can be shown on a model. */
export function isApparel(categoryId: string | null): boolean {
  return categoryId === APPAREL_CATEGORY_ID || (categoryId?.startsWith(`${APPAREL_CATEGORY_ID}-`) ?? false);
}

/** "Clothing" in the taxonomy: garments only, not shoes, bags, jewellery or other accessories. */
const CLOTHING_CATEGORY_ID = "gid://shopify/TaxonomyCategory/aa-1";

/** True if the product is a garment. A subset of isApparel. */
export function isClothing(categoryId: string | null): boolean {
  return categoryId === CLOTHING_CATEGORY_ID || (categoryId?.startsWith(`${CLOTHING_CATEGORY_ID}-`) ?? false);
}

/** The types a product can get, from its Shopify category. A product without a category counts as not apparel. */
export function imageTypesForCategory(categoryId: string | null): readonly ImageType[] {
  return isApparel(categoryId) ? APPAREL_IMAGE_TYPES : OTHER_IMAGE_TYPES;
}

export function isImageType(value: unknown): value is ImageType {
  return IMAGE_TYPES.includes(value as ImageType);
}
