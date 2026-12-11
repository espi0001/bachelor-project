/**
 * Server-only access to Instant images: a fresh link from a saved media id, and downloading one (e.g. for Photoroom
 * and the pixel check).
 */

import "server-only";
import { InstantApiError, instantFetch } from "./client";

// Instant serves an image from its own storage (Cloudflare R2), or from Shopify's CDN for images it got from the shop.
const ALLOWED_HOST_SUFFIXES = [".r2.cloudflarestorage.com"];
const ALLOWED_HOSTS = ["cdn.shopify.com"];

// Only formats Photoroom accepts, so a CDN that converts per request never sends AVIF.
const ACCEPT = "image/webp,image/png,image/jpeg";

const REQUEST_TIMEOUT_MS = 30_000;

function isAllowedImageUrl(url: URL): boolean {
  if (url.protocol !== "https:") return false;
  return ALLOWED_HOSTS.includes(url.hostname) || ALLOWED_HOST_SUFFIXES.some((suffix) => url.hostname.endsWith(suffix));
}

/**
 * Downloads a product image that Instant returned into memory. An image uploaded to Instant has a signed URL that
 * expires after 30 minutes, so call this right after fetching the product. With `maxWidth`, Shopify's CDN sends a copy
 * scaled down to that width; an image in Instant's own storage always comes in full, since its signed URL must not
 * change. Throws if the host is not one Instant uses, or the download fails.
 */
export async function downloadProductImage(url: string, options: { maxWidth?: number } = {}): Promise<Blob> {
  const target = new URL(url);
  // The URL comes from Instant, but checking the host means this can never be used to fetch other addresses.
  if (!isAllowedImageUrl(target)) throw new Error(`Not an Instant image host: ${target.hostname}`);
  if (options.maxWidth && target.hostname === "cdn.shopify.com") {
    target.searchParams.set("width", String(options.maxWidth));
  }

  const res = await fetch(target, {
    headers: { accept: ACCEPT },
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Downloading the image failed (${res.status})`);
  return res.blob();
}

/**
 * A fresh link to one image, from the media id the app saved. Null when Instant does not have it, which is also its
 * answer for another organization's image. A Shopify CDN link for an image from the shop, or a signed link that
 * expires after 30 minutes for one uploaded to Instant, so never save it.
 */
export async function getInstantMediaUrl(mediaId: string): Promise<string | null> {
  try {
    const { data } = await instantFetch<{ data: { url: string } }>(`/pim/media/${encodeURIComponent(mediaId)}`);
    return data.url;
  } catch (e) {
    if (e instanceof InstantApiError && e.status === 404) return null;
    throw e;
  }
}
