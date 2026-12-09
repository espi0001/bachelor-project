/** Fetches the active organization's products and their images from the Instant API, in the app's Product shape. */

import "server-only";
import type { Product, ProductImage } from "@/lib/shopify/products";
import { InstantApiError, instantFetch } from "./client";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** True when the value from the URL looks like an Instant product id. Checked before it goes into an API path. */
export function isInstantProductId(value: string): boolean {
  return UUID_PATTERN.test(value);
}

/** A field's values per locale. Instant sends an empty array when the field has no value in any locale. */
type LocalizedValues = Record<string, unknown> | unknown[];

type InstantField = { values: LocalizedValues };

/** The parts of a product from GET /pim/products that the app reads. The real object has many more keys. */
type InstantProduct = {
  id: string;
  handle: string;
  status: string;
  fields: { name?: InstantField };
  image_count: number;
  /** Signed link to the main image, valid for 30 minutes. Null when the product has no images. */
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
    fields: { alt?: InstantField };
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

/** All images of one product in Instant's order, main image first. One request. */
export async function getProductImages(productId: string): Promise<ProductImage[]> {
  const { data } = await instantFetch<{ data: InstantProductMedia[] }>(`/pim/products/${productId}/media`);
  return data
    .toSorted((a, b) => a.rank.localeCompare(b.rank))
    .map(({ media }) => ({
      id: media.id,
      // A signed URL that works for 30 minutes. Render it, never store it.
      url: media.url,
      altText: firstLocalizedText(media.fields.alt),
      width: media.width,
      height: media.height,
      // The app does not read a file size from Instant yet, so the file size rules show it as unknown.
      fileSize: null,
    }));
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
    // The Google category is a field in Instant. Not read yet.
    categoryId: null,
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
