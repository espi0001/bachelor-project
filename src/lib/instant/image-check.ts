/**
 * The stored image check of an organization's Instant products: which image facts the last sync found (pixel check
 * included), which products need a new check, and saving a check. Used by the sync, the overview and the product page.
 */

import "server-only";
import { sql } from "@/lib/db";
import { isCurrentPixels, withPixelChecks } from "@/lib/pixel-check";
import type { PixelFacts, ProductImage } from "@/lib/product";
import { instantFetch } from "./client";
import { getProductImages, imageTypeNameLookup, knownFileSize, mapWithLimit, type InstantProductSummary } from "./products";

/** One image as product_image_check stores it. No URL: an image uploaded to Instant has a URL that expires. */
type StoredImage = Pick<ProductImage, "id" | "width" | "height" | "fileSize" | "altText" | "imageType" | "pixels">;

/** What the last check found for one product. */
export type StoredImageCheck = {
  images: StoredImage[];
  checkedAt: Date;
};

/** Why a product needs a new check. */
export type CheckNeed = "not-checked" | "images-changed";

/** One run of "Sync with Instant". finishedAt is null while it runs, or when it was stopped before the end. */
export type ProductSync = {
  id: string;
  startedAt: Date;
  finishedAt: Date | null;
  productCount: number;
};

/** One image from GET /pim/media, with the products it is connected to. */
type InstantMediaChange = {
  updated_at: string;
  connections: { product_id: string | null; mediable_type: string; updated_at: string }[];
};

type InstantMediaPage = {
  data: InstantMediaChange[];
  meta: { current_page: number; last_page: number };
};

// How many products are checked at the same time inside one batch.
const MEDIA_REQUESTS_AT_ONCE = 8;

/** The stored check of every product of the organization, by Instant product id. */
export async function getStoredImageChecks(orgId: string): Promise<Map<string, StoredImageCheck>> {
  const rows = await sql<{ instant_product_id: string; images: StoredImage[]; checked_at: Date }[]>`
    SELECT instant_product_id, images, checked_at
    FROM product_image_check
    WHERE auth_org_id = ${orgId}
  `;
  return new Map(rows.map((row) => [row.instant_product_id, { images: row.images, checkedAt: row.checked_at }]));
}

/** Saves what a check found for one product, replacing the previous check. */
export async function saveImageCheck(orgId: string, productId: string, images: ProductImage[]): Promise<void> {
  const stored: StoredImage[] = images.map(({ id, width, height, fileSize, altText, imageType, pixels }) => ({
    id,
    width,
    height,
    fileSize,
    altText,
    imageType,
    pixels,
  }));
  await sql`
    INSERT INTO product_image_check (auth_org_id, instant_product_id, images, checked_at)
    VALUES (${orgId}, ${productId}, ${sql.json(stored)}, now())
    ON CONFLICT (auth_org_id, instant_product_id)
    DO UPDATE SET images = EXCLUDED.images, checked_at = EXCLUDED.checked_at
  `;
}

/**
 * Fetches the images of each product from Instant, runs the pixel check on them, and saves them as its new check. A few
 * products at a time. Throws InstantApiError if a request to Instant fails; the products before it stay saved. A failed
 * pixel check does not throw: the image is saved without pixel facts.
 */
export async function checkProducts(orgId: string, productIds: string[]): Promise<void> {
  const imageTypeNames = imageTypeNameLookup();
  await mapWithLimit(productIds, MEDIA_REQUESTS_AT_ONCE, async (productId) => {
    const images = await getProductImages(productId, imageTypeNames);
    await saveImageCheck(orgId, productId, await withPixelChecks(images));
  });
}

/**
 * The stored pixel facts of one product's images, by image id. The product page shows them, since it gets its images
 * from Instant, which has no pixel facts.
 */
export async function getStoredPixels(orgId: string, productId: string): Promise<Map<string, PixelFacts>> {
  const [row] = await sql<{ images: StoredImage[] }[]>`
    SELECT images
    FROM product_image_check
    WHERE auth_org_id = ${orgId} AND instant_product_id = ${productId}
  `;
  const pixels = new Map<string, PixelFacts>();
  for (const image of row?.images ?? []) {
    if (isCurrentPixels(image.pixels)) pixels.set(image.id, image.pixels);
  }
  return pixels;
}

/**
 * The newest time any image of each product changed in Instant since `since`: an image edited, or connected to the
 * product. Reads the organization's images newest first, and stops at the first one older than `since`, so it is
 * usually one request. An image removed from a product is not in this list; the image count catches that.
 */
async function imageChangesSince(since: Date): Promise<Map<string, Date>> {
  const changes = new Map<string, Date>();
  let page = 1;
  let lastPage = 1;
  do {
    const result = await instantFetch<InstantMediaPage>(`/pim/media?sort=-updated_at&per_page=100&page=${page}`);
    for (const media of result.data) {
      const mediaChangedAt = new Date(media.updated_at);
      for (const connection of media.connections) {
        if (connection.mediable_type !== "product" || !connection.product_id) continue;
        // Connecting an existing image to a product changes the connection, not the image.
        const changedAt = new Date(Math.max(mediaChangedAt.getTime(), new Date(connection.updated_at).getTime()));
        const known = changes.get(connection.product_id);
        if (!known || changedAt > known) changes.set(connection.product_id, changedAt);
      }
      // Sorted newest first, so everything after this is older than the oldest check.
      if (mediaChangedAt < since) return changes;
    }
    lastPage = result.meta.last_page;
    page++;
  } while (page <= lastPage);
  return changes;
}

/**
 * Which products need a new check, and why: no stored check yet (or one saved before file sizes, image types or pixel
 * facts were stored), an image changed in Instant after the product was checked, or Instant has a different number of images
 * than the check found (an image was added or removed).
 */
export async function productsNeedingCheck(
  products: InstantProductSummary[],
  stored: Map<string, StoredImageCheck>,
): Promise<Map<string, CheckNeed>> {
  const needs = new Map<string, CheckNeed>();
  let oldestCheck: Date | null = null;
  for (const check of stored.values()) {
    if (!oldestCheck || check.checkedAt < oldestCheck) oldestCheck = check.checkedAt;
  }
  // Nothing is stored yet, so there is nothing to compare: every product is "not checked", without asking Instant.
  const changes = oldestCheck ? await imageChangesSince(oldestCheck) : new Map<string, Date>();

  for (const product of products) {
    const check = stored.get(product.id);
    // A check saved before file sizes, image types or pixel facts were stored has no such key at all. A null value is
    // a real "Instant has none" (or a pixel check that failed), which a new check would not change.
    if (
      !check ||
      check.images.some(
        (image) =>
          !("fileSize" in image) ||
          !("imageType" in image) ||
          !("pixels" in image) ||
          // Facts from an older version of the pixel check are measured again. Null (the check failed) is kept.
          (image.pixels !== null && !isCurrentPixels(image.pixels)),
      )
    ) {
      needs.set(product.id, "not-checked");
      continue;
    }
    const changedAt = changes.get(product.id);
    if ((changedAt && changedAt > check.checkedAt) || product.imageCount !== check.images.length) {
      needs.set(product.id, "images-changed");
    }
  }
  return needs;
}

/** The images of a stored check in the shape the image rules read. The URL is only set for the main image, from the list. */
export function storedImagesForRules(check: StoredImageCheck, thumbnailUrl: string | null): ProductImage[] {
  // fileSize, imageType and pixels are missing on a check saved before they were stored, so they count as unknown until
  // the next sync. A check saved before knownFileSize existed can hold Instant's -1, which is unknown too.
  return check.images.map((image, i) => ({
    ...image,
    url: i === 0 ? (thumbnailUrl ?? "") : "",
    fileSize: knownFileSize(image.fileSize),
    imageType: image.imageType ?? null,
    pixels: isCurrentPixels(image.pixels) ? image.pixels : null,
  }));
}

/** The organization's newest sync, or null if it never synced. */
export async function getLatestSync(orgId: string): Promise<ProductSync | null> {
  const [row] = await sql<{ id: string; started_at: Date; finished_at: Date | null; product_count: number }[]>`
    SELECT id, started_at, finished_at, product_count
    FROM product_sync
    WHERE auth_org_id = ${orgId}
    ORDER BY started_at DESC
    LIMIT 1
  `;
  return row
    ? { id: row.id, startedAt: row.started_at, finishedAt: row.finished_at, productCount: row.product_count }
    : null;
}

/** The newest sync that ran to the end, for "Last checked". */
export async function getLatestFinishedSync(orgId: string): Promise<ProductSync | null> {
  const [row] = await sql<{ id: string; started_at: Date; finished_at: Date; product_count: number }[]>`
    SELECT id, started_at, finished_at, product_count
    FROM product_sync
    WHERE auth_org_id = ${orgId} AND finished_at IS NOT NULL
    ORDER BY started_at DESC
    LIMIT 1
  `;
  return row
    ? { id: row.id, startedAt: row.started_at, finishedAt: row.finished_at, productCount: row.product_count }
    : null;
}

/** Records the start of a sync that has `productCount` products to check. Returns its id. */
export async function startSync(orgId: string, productCount: number): Promise<string> {
  const [row] = await sql<{ id: string }[]>`
    INSERT INTO product_sync (auth_org_id, product_count)
    VALUES (${orgId}, ${productCount})
    RETURNING id
  `;
  return row.id;
}

/** Marks a sync as finished. Only matches a sync of the organization, since the id comes from the browser. */
export async function finishSync(orgId: string, syncId: string): Promise<boolean> {
  const rows = await sql`
    UPDATE product_sync SET finished_at = now()
    WHERE id = ${syncId} AND auth_org_id = ${orgId} AND finished_at IS NULL
  `;
  return rows.count === 1;
}
