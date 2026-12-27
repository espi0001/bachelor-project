/** Fetches the active organization's products and their images from the Instant API, in the app's Product shape. */

import "server-only";
import { INSTANT_IMAGE_TYPE_NAMES } from "@/lib/image-types";
import type { Product, ProductImage } from "@/lib/product";
import { InstantApiError, instantFetch } from "./client";
import { getFieldOptions, optionHasLabel, type FieldOption } from "./fields";
import { isInstantProductId } from "./product-id";

/** A field's values per locale. Instant sends an empty array when the field has no value in any locale. */
type LocalizedValues = Record<string, unknown> | unknown[];

type InstantField = { values: LocalizedValues };

/** A single select field. Every locale holds the same option key; an empty array means no option is chosen. */
type InstantSelectField = { id: string; values: LocalizedValues };

/**
 * The product's category: a reference to Shopify's Standard Product Taxonomy, per locale. Real products send the ids
 * as plain strings, { "da": ["gid://shopify/TaxonomyCategory/ha-10-1-5-1"] }, while the API description's example has
 * objects, [{ "id": "gid://…", "name": "…" }]. Both are read.
 */
type InstantCategoryField = { values: Record<string, unknown[]> | unknown[] };

/** The parts of a product from GET /pim/products that the app reads. The real object has many more keys. */
type InstantProduct = {
  id: string;
  handle: string;
  status: string;
  fields: { name?: InstantField; taxonomy_category?: InstantCategoryField };
  image_count: number;
  /** Link to the main image: Shopify's CDN for an image from the shop, or signed for 30 minutes if uploaded to Instant.
   * Null when the product has no images. */
  thumbnail_url: string | null;
};

/** A product as the list from Instant has it: fast to fetch, but only the main image and without its size. */
export type InstantProductSummary = {
  id: string;
  title: string;
  status: Product["status"];
  imageCount: number;
  thumbnailUrl: string | null;
};

type InstantProductPage = {
  data: InstantProduct[];
  meta: { current_page: number; last_page: number; total: number };
};

/** One image connected to a product, from GET /pim/products/{product}/media. */
type InstantProductMedia = {
  rank: string;
  media: {
    id: string;
    url: string;
    width: number | null;
    height: number | null;
    /** Bytes. -1 for an image hosted by Shopify, where Instant does not know the size. */
    file_size: number | null;
    /** When the media last changed. Typed as optional: the app only reads it to skip work, never to decide a rule. */
    updated_at?: string;
    fields: { alt?: InstantField; image_type?: InstantSelectField };
  };
};

const PRODUCTS_PER_PAGE = 100; // Instant's maximum

// Instant's system statuses. A catalog can also add its own workflow steps, which arrive as a UUID.
const STATUS_FROM_INSTANT: Record<string, Product["status"]> = {
  active: "ACTIVE",
  draft: "DRAFT",
  archived: "ARCHIVED",
  unlisted: "UNLISTED",
};

/**
 * The first locale that has a text value. Instant has no "main" value, and the catalog decides which locales
 * exist, so the app cannot assume "en". Returns null when no locale has a value.
 */
function firstLocalizedText(field: InstantField | undefined): string | null {
  if (!field || Array.isArray(field.values)) return null;
  for (const value of Object.values(field.values)) {
    if (typeof value === "string" && value.trim() !== "") return value;
  }
  return null;
}

/** Turns an "Image type" option key into its name. Made with imageTypeNameLookup. */
export type ImageTypeNames = (fieldId: string, optionKey: string) => Promise<string | null>;

/**
 * The option's name as the app spells it when a label matches one of the known image types, otherwise its first
 * label. A catalog's own option keeps its label.
 */
function optionName(option: FieldOption): string | null {
  const known = Object.values(INSTANT_IMAGE_TYPE_NAMES).find((name) => optionHasLabel(option, name));
  if (known) return known;
  return Object.values(option.labels).map((label) => label.trim()).find((label) => label !== "") ?? null;
}

/**
 * Looks up "Image type" option names, fetching each field's options once. Make one per batch of products, so a sync
 * asks Instant for the options once instead of once per product.
 */
export function imageTypeNameLookup(): ImageTypeNames {
  const namesByField = new Map<string, Promise<Map<string, string | null>>>();
  return async (fieldId, optionKey) => {
    let names = namesByField.get(fieldId);
    if (!names) {
      names = getFieldOptions(fieldId).then((options) => new Map(options.map((o) => [o.key, optionName(o)])));
      namesByField.set(fieldId, names);
    }
    return (await names).get(optionKey) ?? null;
  };
}

/** The option key a single select field holds, or null when none is chosen. */
function selectedOption(field: InstantSelectField | undefined): string | null {
  if (!field || Array.isArray(field.values)) return null;
  const key = Object.values(field.values).find((value) => typeof value === "string" && value !== "");
  return typeof key === "string" ? key : null;
}

/**
 * A file size in bytes, or null when it is unknown. Instant sends -1 for an image hosted by Shopify; reading that as a
 * size would make the file-size rules pass without checking anything.
 */
export function knownFileSize(bytes: number | null | undefined): number | null {
  return typeof bytes === "number" && bytes >= 0 ? bytes : null;
}

/**
 * All images of one product in Instant's order, main image first. One request, plus one for the "Image type" options
 * the first time `imageTypeNames` meets the field.
 */
export async function getProductImages(
  productId: string,
  imageTypeNames: ImageTypeNames = imageTypeNameLookup(),
): Promise<ProductImage[]> {
  const { data } = await instantFetch<{ data: InstantProductMedia[] }>(`/pim/products/${productId}/media`);
  return Promise.all(
    data
      // Ranks are fractional-index keys, ordered by character code: a media moved first gets a rank like "Zz", which
      // sorts before "a0". localeCompare ignores case and would put it last.
      .toSorted((a, b) => (a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0))
      .map(async ({ media }) => {
        const typeField = media.fields.image_type;
        const optionKey = selectedOption(typeField);
        return {
          id: media.id,
          // Shopify's CDN for an image from the shop, or a signed URL that works for 30 minutes for one uploaded to
          // Instant. Render it, never store it.
          url: media.url,
          altText: firstLocalizedText(media.fields.alt),
          width: media.width,
          height: media.height,
          fileSize: knownFileSize(media.file_size),
          imageType: typeField && optionKey ? await imageTypeNames(typeField.id, optionKey) : null,
          changedAt: media.updated_at ?? null,
        };
      }),
  );
}

/**
 * The ids of the media on a product, in no particular order. One request, without the "Image type" lookups
 * getProductImages does, for when only membership matters. Throws InstantApiError, e.g. 404 for a deleted product.
 */
export async function getProductMediaIds(productId: string): Promise<string[]> {
  const { data } = await instantFetch<{ data: InstantProductMedia[] }>(`/pim/products/${productId}/media`);
  return data.map(({ media }) => media.id);
}

/**
 * True when the image is on the product in this organization's Instant catalog. Instant reads the organization from
 * the session token, so another organization's product is not found. False for a deleted product.
 */
export async function isMediaOnProduct(productId: string, mediaId: string): Promise<boolean> {
  try {
    // Only the ids: callers check one image at a time, so the full gallery with its image types would be read N times.
    return (await getProductMediaIds(productId)).includes(mediaId);
  } catch (e) {
    if (e instanceof InstantApiError && e.status === 404) return false;
    throw e;
  }
}

/** Runs `task` on every item with at most `limit` running at the same time, and keeps the order. */
export async function mapWithLimit<T, R>(items: T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await task(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

function titleOf(product: InstantProduct): string {
  return firstLocalizedText(product.fields.name) ?? product.handle;
}

/**
 * The product's Shopify taxonomy id, the same value Shopify's own category had, so isApparel() reads it as before.
 * Null when no category is set. A category is the same in every locale, so the first one with a value is used.
 */
function categoryOf(product: InstantProduct): string | null {
  const values = product.fields.taxonomy_category?.values;
  if (!values || Array.isArray(values)) return null;
  for (const references of Object.values(values)) {
    const first: unknown = Array.isArray(references) ? references[0] : undefined;
    const id = typeof first === "object" && first !== null ? (first as { id?: unknown }).id : first;
    if (typeof id === "string" && id !== "") return id;
  }
  return null;
}

function statusOf(product: InstantProduct): Product["status"] {
  // A workflow step of the catalog's own is not live in the shop, so it counts as a draft here.
  return STATUS_FROM_INSTANT[product.status] ?? "DRAFT";
}

function toProduct(product: InstantProduct, images: ProductImage[]): Product {
  return {
    id: product.id,
    title: titleOf(product),
    handle: product.handle,
    status: statusOf(product),
    categoryId: categoryOf(product),
    images,
    // The media route returns every image in one response.
    mediaHasNextPage: false,
  };
}

/**
 * One product of the active organization with all its images, or null when Instant does not have it.
 * Instant answers 404 for a product of another organization too, so this can never return someone else's product.
 */
export async function getInstantProduct(productId: string): Promise<Product | null> {
  if (!isInstantProductId(productId)) return null;
  try {
    const [{ data }, images] = await Promise.all([
      instantFetch<{ data: InstantProduct }>(`/pim/products/${productId}`),
      getProductImages(productId),
    ]);
    return toProduct(data, images);
  } catch (e) {
    if (e instanceof InstantApiError && e.status === 404) return null;
    throw e;
  }
}

/** Every page of the product list. Instant reads the organization from the session token. */
async function fetchAllProducts(): Promise<InstantProduct[]> {
  const products: InstantProduct[] = [];
  let page = 1;
  let lastPage = 1;
  do {
    const result = await instantFetch<InstantProductPage>(`/pim/products?page=${page}&per_page=${PRODUCTS_PER_PAGE}`);
    products.push(...result.data);
    lastPage = result.meta.last_page;
    page++;
  } while (page <= lastPage);
  return products;
}

/**
 * Every product of the active organization, without fetching each one's images: one request per 100 products.
 * Throws InstantApiError if a request fails.
 */
export async function listInstantProducts(): Promise<InstantProductSummary[]> {
  const products = await fetchAllProducts();
  return products.map((product) => ({
    id: product.id,
    title: titleOf(product),
    status: statusOf(product),
    imageCount: product.image_count,
    thumbnailUrl: product.thumbnail_url,
  }));
}

/**
 * The names of a few products, by id. One request per product, a few at a time, so only for short lists such as the
 * approval page. A product Instant does not have (deleted, or another organization's) is left out.
 */
export async function getInstantProductTitles(productIds: string[]): Promise<Map<string, string>> {
  const ids = [...new Set(productIds)].filter(isInstantProductId);
  const titles = await mapWithLimit(ids, 8, async (id) => {
    try {
      const { data } = await instantFetch<{ data: InstantProduct }>(`/pim/products/${id}`);
      return [id, titleOf(data)] as const;
    } catch (e) {
      if (e instanceof InstantApiError && e.status === 404) return null;
      throw e;
    }
  });
  return new Map(titles.filter((entry) => entry !== null));
}

/**
 * What uploading an image to a product needs: its name, the locales its catalog writes text in (read from the locales
 * of its name), and its category, which decides the image type. Null when the product does not exist in the
 * organization (404).
 */
export async function getInstantProductForUpload(
  productId: string,
): Promise<{ title: string; locales: string[]; categoryId: string | null } | null> {
  if (!isInstantProductId(productId)) return null;
  try {
    const { data } = await instantFetch<{ data: InstantProduct }>(`/pim/products/${productId}`);
    const values = data.fields.name?.values;
    return {
      title: titleOf(data),
      locales: values && !Array.isArray(values) ? Object.keys(values) : [],
      categoryId: categoryOf(data),
    };
  } catch (e) {
    if (e instanceof InstantApiError && e.status === 404) return null;
    throw e;
  }
}

/**
 * Only a product's category, without its images: one request instead of two. Null when the product does not exist in
 * the organization (404); `categoryId` is null when it exists but has no category.
 */
export async function getInstantProductCategory(productId: string): Promise<{ categoryId: string | null } | null> {
  if (!isInstantProductId(productId)) return null;
  try {
    const { data } = await instantFetch<{ data: InstantProduct }>(`/pim/products/${productId}`);
    return { categoryId: categoryOf(data) };
  } catch (e) {
    if (e instanceof InstantApiError && e.status === 404) return null;
    throw e;
  }
}
