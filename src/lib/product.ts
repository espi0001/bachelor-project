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
  /**
   * True when the image is one flat color. Found by downloading the image when the image check is saved, so Instant
   * never has it: missing or null means not checked.
   */
  isSingleColor?: boolean | null;
  /** When Instant last changed the image, as an ISO date. Lets the image check reuse an earlier result. */
  changedAt?: string | null;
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
