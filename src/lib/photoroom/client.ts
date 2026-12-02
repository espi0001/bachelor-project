/**
 * Server-only client for Photoroom's Image Editing API: sends an image file plus options and returns the edited image.
 * Every call to Photoroom goes through this file.
 */

import "server-only";

// Docs: https://docs.photoroom.com/image-editing-api-plus-plan
// Sandbox keys (prefix "sandbox_") use the same endpoint, are free and return watermarked images,
// so switching to a live key only means changing PHOTOROOM_API_KEY.
const PHOTOROOM_EDIT_URL = "https://image-api.photoroom.com/v2/edit";

// AI generation can take a while. Fail instead of hanging the request forever.
const REQUEST_TIMEOUT_MS = 90_000;

export type PhotoroomResult = {
  /** The edited image as raw bytes. */
  data: Buffer;
  /** E.g. "image/png". */
  contentType: string;
};

/**
 * Photoroom refused the request because the account's quota is used up (HTTP 429). A sandbox key allows 100 calls a
 * day and 1,000 a month, so this goes away by itself later. Its own class so the page can say so instead of "try again".
 * Docs: https://docs.photoroom.com/image-editing-api-plus-plan/sandbox-mode
 */
export class PhotoroomQuotaError extends Error {
  constructor(details: string) {
    super(`Photoroom's quota is used up: ${details}`);
    this.name = "PhotoroomQuotaError";
  }
}

/** The message users see for a PhotoroomQuotaError. They cannot fix it themselves, only wait. */
export const PHOTOROOM_QUOTA_MESSAGE = "The image generator has reached its usage limit. Try again later.";

function getApiKey(): string {
  const apiKey = process.env.PHOTOROOM_API_KEY;
  if (!apiKey) {
    throw new Error("Missing Photoroom config. Set PHOTOROOM_API_KEY in .env.local");
  }
  return apiKey;
}

/**
 * Sends an image file to Photoroom's /v2/edit endpoint with the given options
 * (e.g. { "ghostMannequin.mode": "ai.auto" }) and returns the edited image.
 * `headers` are extra request headers, e.g. the AI model version, which Photoroom reads from headers, not options.
 * Throws PhotoroomQuotaError if the quota is used up, and a plain Error for any other error or a timeout.
 */
export async function photoroomEdit(
  image: Blob,
  options: Record<string, string>,
  headers: Record<string, string> = {},
): Promise<PhotoroomResult> {
  // We always send the file, never a URL for Photoroom to fetch: Photoroom sometimes got errors from Shopify's CDN
  // that our server does not get, and it cannot reach a local Supabase (127.0.0.1) in development.
  // A file goes as multipart form data (imageFile), with the options as form fields.
  // Docs: https://docs.photoroom.com/getting-started/api-reference-openapi
  const body = new FormData();
  body.set("imageFile", image);
  for (const [key, value] of Object.entries(options)) {
    body.set(key, value);
  }

  const res = await fetch(PHOTOROOM_EDIT_URL, {
    method: "POST",
    // The API key goes last so an extra header can never replace it.
    headers: { ...headers, "x-api-key": getApiKey() },
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (res.status === 429) throw new PhotoroomQuotaError(await res.text());
  if (!res.ok) {
    // Photoroom returns a JSON error body (e.g. invalid argument). It never contains our key.
    throw new Error(`Photoroom request failed (${res.status}): ${await res.text()}`);
  }

  return {
    data: Buffer.from(await res.arrayBuffer()),
    contentType: res.headers.get("content-type") ?? "image/png",
  };
}
