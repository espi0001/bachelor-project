/**
 * The app's own shape of a product and its images, shared by the pages, the image rules and the generate form.
 * Instant's answers are turned into it in `@/lib/instant/products`.
 */

export type ProductImage = {
  /** Instant's media id. */
  id: string;
  url: string;
  altText: string | null;
  /** Pixels. Null when Instant does not know the size. */
  width: number | null;
  height: number | null;
  /** Bytes. Null when Instant does not know the file size. */
  fileSize: number | null;
  /** The name of the option in Instant's "Image type" field, e.g. "Packshot". Null when the image has no type. */
  imageType: string | null;
  /** What the pixel check measured. Null when the image has not been checked yet, or could not be. */
  pixels: PixelFacts | null;
};

/** What the pixel check measures in an image (see @/lib/pixel-check). */
export type PixelFacts = {
  /** The version of the check that measured them (PIXEL_CHECK_VERSION). Older facts are measured again. */
  version: number;
  /** The largest standard deviation of R, G or B, from 0 to about 128. Close to 0 for one flat colour. */
  colorSpread: number;
  /** True when a flat band of one colour runs around all four edges. */
  hasBorder: boolean;
  /** True when most of the edge (inside a border) is one colour. False for a scene, where framing is not measured. */
  hasPlainBackground: boolean;
  /**
   * How much of the image the product fills (0–1): its width or height as a share of the image's, whichever is larger,
   * inside a border. Null without a plain background, or when nothing differs from the background.
   */
  productShare: number | null;
};

export type Product = {
  /** Instant's product id. The product page URL ends with it (see productHref in @/lib/product-url). */
  id: string;
  title: string;
  handle: string;
  /** Instant's status. A status of the catalog's own counts as DRAFT, since it is not live in the shop. */
  status: "ACTIVE" | "ARCHIVED" | "DRAFT" | "UNLISTED";
  /** Shopify Standard Product Taxonomy ID, e.g. "gid://shopify/TaxonomyCategory/aa-1". Null if none is set. */
  categoryId: string | null;
  images: ProductImage[];
  /** True when the image list may be incomplete. Instant returns every image, so it is false there. */
  mediaHasNextPage: boolean;
};
