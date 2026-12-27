/**
 * The stored image check of an organization's Instant products: which image facts the last sync found, which products
 * need a new check, and saving a check. Used by "Sync with Instant", the overview and the product page.
 */

import "server-only";
import { sql } from "@/lib/db";
import type { ProductImage } from "@/lib/product";
import { checkSingleColor } from "@/lib/single-color-image";
import { instantFetch } from "./client";
import { getProductImages, imageTypeNameLookup, knownFileSize, mapWithLimit, type InstantProductSummary } from "./products";

/** One image as product_image_check stores it. No URL: an image uploaded to Instant has a URL that expires. */
type StoredImage = Pick<ProductImage, "id" | "width" | "height" | "fileSize" | "altText" | "imageType" | "isSingleColor">;

/** What the last check found for one product. */
export type StoredImageCheck = {
  images: StoredImage[];
  checkedAt: Date;
};

/**
 * Why a product needs a new check. "check-failed": an image could not be downloaded for the single-color check last
 * time. The stored issues still hold, so the list shows them as usual, but the next sync tries again.
 */
export type CheckNeed = "not-checked" | "images-changed" | "check-failed";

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

/**
 * The longest the single-color downloads of one request may take together. Vercel stops a function after 300 seconds,
 * and a sync batch also waits for Instant, so this keeps well clear of that limit. Images not reached in time are
 * saved as not checked and retried by the next sync.
 */
const DOWNLOAD_BUDGET_MS = 60_000;

// How many images of one product are downloaded at the same time for the single-color check. With
// MEDIA_REQUESTS_AT_ONCE products at once, that is at most 32 downloads.
const IMAGE_DOWNLOADS_AT_ONCE = 4;

/** The stored check of every product of the organization, by Instant product id. */
export async function getStoredImageChecks(orgId: string): Promise<Map<string, StoredImageCheck>> {
  const rows = await sql<{ instant_product_id: string; images: StoredImage[]; checked_at: Date }[]>`
    SELECT instant_product_id, images, checked_at
    FROM product_image_check
    WHERE auth_org_id = ${orgId}
  `;
  return new Map(rows.map((row) => [row.instant_product_id, { images: row.images, checkedAt: row.checked_at }]));
}

/** The stored check of one product of the organization, or null if it was never checked. */
export async function getStoredImageCheck(orgId: string, productId: string): Promise<StoredImageCheck | null> {
  const [row] = await sql<{ images: StoredImage[]; checked_at: Date }[]>`
    SELECT images, checked_at
    FROM product_image_check
    WHERE auth_org_id = ${orgId} AND instant_product_id = ${productId}
  `;
  return row ? { images: row.images, checkedAt: row.checked_at } : null;
}

/**
 * The single-color result of the last check for this image, when it is still valid: the image was checked, and Instant
 * has not changed it since. Null otherwise, so it is downloaded again. Without this, a retry would start from the first
 * image every time, and when the deadline keeps running out, the last images would never be reached.
 */
function earlierSingleColor(image: ProductImage, previous: StoredImageCheck | null): boolean | null {
  // No date from Instant means the app cannot tell whether the image changed, so it checks it again.
  if (!previous || !image.changedAt) return null;
  if (new Date(image.changedAt) > previous.checkedAt) return null;
  return previous.images.find((stored) => stored.id === image.id)?.isSingleColor ?? null;
}

/**
 * Saves what a check found for one product, replacing the previous check. Downloads each image for the single-color
 * check first, because Instant does not know it, unless the last check already has a result for an unchanged image.
 * An image that cannot be downloaded is saved as not checked.
 * `fetchedAt` is when the images were read from Instant, taken before that request: the downloads can take a while,
 * and an image edited in Instant meanwhile must still count as changed after this check (see productsNeedingCheck).
 * `deadline` ends the downloads; a caller that checks several products in one request passes one shared deadline.
 */
export async function saveImageCheck(
  orgId: string,
  productId: string,
  images: ProductImage[],
  fetchedAt: Date,
  deadline: AbortSignal = AbortSignal.timeout(DOWNLOAD_BUDGET_MS),
): Promise<void> {
  const previous = await getStoredImageCheck(orgId, productId);
  const singleColors = await mapWithLimit(images, IMAGE_DOWNLOADS_AT_ONCE, async (image) => {
    const earlier = earlierSingleColor(image, previous);
    return earlier ?? (await checkSingleColor(image.url, deadline));
  });
  const stored: StoredImage[] = images.map(({ id, width, height, fileSize, altText, imageType }, i) => ({
    id,
    width,
    height,
    fileSize,
    altText,
    imageType,
    isSingleColor: singleColors[i],
  }));
  await sql`
    INSERT INTO product_image_check (auth_org_id, instant_product_id, images, checked_at)
    VALUES (${orgId}, ${productId}, ${sql.json(stored)}, ${fetchedAt})
    ON CONFLICT (auth_org_id, instant_product_id)
    DO UPDATE SET images = EXCLUDED.images, checked_at = EXCLUDED.checked_at
    -- The sync and the product page can check the same product at once. The slower one must not replace a newer read.
    WHERE product_image_check.checked_at <= EXCLUDED.checked_at
  `;
}

/**
 * Fetches the images of each product from Instant and saves them as its new check. A few at a time, so a batch
 * of 20 takes about as long as 3 requests. Throws InstantApiError if a request fails; the products before it stay saved.
 */
export async function checkProducts(orgId: string, productIds: string[]): Promise<void> {
  const imageTypeNames = imageTypeNameLookup();
  // One deadline for the whole batch, since the batch is one request with one time limit.
  const deadline = AbortSignal.timeout(DOWNLOAD_BUDGET_MS);
  await mapWithLimit(productIds, MEDIA_REQUESTS_AT_ONCE, async (productId) => {
    const fetchedAt = new Date();
    await saveImageCheck(orgId, productId, await getProductImages(productId, imageTypeNames), fetchedAt, deadline);
  });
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
 * Which products need a new check, and why: no stored check yet (or one saved before file sizes, image types or the
 * single-color result were stored), an image changed in Instant after the product was checked, or Instant has a different number of images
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
    // A check saved before file sizes, image types or the single-color result were stored has no such key at all. A
    // null file size or image type is a real "Instant has none", which a new check would not change. A null
    // single-color result is a failed download, retried below.
    if (
      !check ||
      check.images.some((image) => !("fileSize" in image) || !("imageType" in image) || !("isSingleColor" in image))
    ) {
      needs.set(product.id, "not-checked");
      continue;
    }
    const changedAt = changes.get(product.id);
    if ((changedAt && changedAt > check.checkedAt) || product.imageCount !== check.images.length) {
      needs.set(product.id, "images-changed");
    } else if (check.images.some((image) => image.isSingleColor === null)) {
      // A failed download is often temporary (a timeout, the CDN down), so try again. An image that can never be
      // read is downloaded again on every sync; that costs one small download, and it still shows Not checked.
      needs.set(product.id, "check-failed");
    }
  }
  return needs;
}

/** The images of a stored check in the shape the image rules read. The URL is only set for the main image, from the list. */
export function storedImagesForRules(check: StoredImageCheck, thumbnailUrl: string | null): ProductImage[] {
  // fileSize and imageType are missing on a check saved before they were stored, so they count as unknown until the
  // next sync. A check saved before knownFileSize existed can hold Instant's -1, which is unknown too.
  return check.images.map((image, i) => ({
    ...image,
    url: i === 0 ? (thumbnailUrl ?? "") : "",
    fileSize: knownFileSize(image.fileSize),
    imageType: image.imageType ?? null,
    isSingleColor: image.isSingleColor ?? null,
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
