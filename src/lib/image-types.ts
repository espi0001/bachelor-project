/**
 * The image types a user can generate, with their names and which products they fit, and the names of Instant's
 * "Image type" options. Shared by the generate dialog, the image rules and the server.
 */

// The ids are saved in generated_image.type, so do not rename one that has been used.
// "upscale" has its own dialog and is never offered in the generate dialog (see imageTypesForCategory).
export const IMAGE_TYPES = ["packshot", "onModel", "lifestyleImage", "upscale"] as const;
export type ImageType = (typeof IMAGE_TYPES)[number];

export const IMAGE_TYPE_LABELS: Record<ImageType, string> = {
  packshot: "Packshot",
  onModel: "On model",
  lifestyleImage: "Lifestyle",
  upscale: "Upscale",
};

/** How an image's alt text starts ("… of <product>"). The labels above do not read well in a sentence. */
export const IMAGE_TYPE_ALT_TEXTS: Record<ImageType, string> = {
  packshot: "Packshot",
  onModel: "On-model image",
  lifestyleImage: "Lifestyle image",
  upscale: "Upscaled image",
};

/** The option names of Instant's "Image type" field. Option ids differ per catalog, so the app matches on these. */
export const INSTANT_IMAGE_TYPE_NAMES = {
  packshot: "Packshot",
  onModelStudio: "On model studio",
  onModelLifestyle: "On model lifestyle",
  lifestyle: "Lifestyle",
} as const;

/**
 * The name of the option in Instant's "Image type" field that a generated image gets. Instant matches by this name,
 * since option ids differ per catalog. Null for upscale, which takes its source image's type instead.
 * A lifestyle image of apparel shows the product on a model (see generateLifestyleImage), so it is "On model lifestyle".
 */
export function instantImageTypeName(type: ImageType, categoryId: string | null): string | null {
  switch (type) {
    case "packshot":
      return INSTANT_IMAGE_TYPE_NAMES.packshot;
    case "onModel":
      return INSTANT_IMAGE_TYPE_NAMES.onModelStudio;
    case "lifestyleImage":
      return isApparel(categoryId)
        ? INSTANT_IMAGE_TYPE_NAMES.onModelLifestyle
        : INSTANT_IMAGE_TYPE_NAMES.lifestyle;
    case "upscale":
      return null;
  }
}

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

/**
 * The types the generate dialog offers a product, from its taxonomy category. A product without a category counts as
 * not apparel. Upscale is not one of them: it fits every product and has its own dialog.
 */
export function imageTypesForCategory(categoryId: string | null): readonly ImageType[] {
  return isApparel(categoryId) ? APPAREL_IMAGE_TYPES : OTHER_IMAGE_TYPES;
}

/**
 * True if an image of `type` shows the product on an AI model, so the user can choose the model's gender. Takes whether
 * the product is apparel, not its category, because the generate dialog only knows the types the product is offered.
 */
export function showsModel(type: ImageType, isApparelProduct: boolean): boolean {
  return type === "onModel" || (type === "lifestyleImage" && isApparelProduct);
}

export function isImageType(value: unknown): value is ImageType {
  return IMAGE_TYPES.includes(value as ImageType);
}
