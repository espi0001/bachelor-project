/** Client for the Instant API. Every request carries the signed-in user's Clerk session token. */

import "server-only";
import { auth } from "@clerk/nextjs/server";

/** Thrown when Instant answers with a status that is not 2xx. Keeps the status and body for the page to show. */
export class InstantApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: string,
  ) {
    super(`Instant API request failed (${status}): ${body}`);
  }
}

/**
 * Thrown when Instant answers 402: the organization has no active Instant plan, which e.g. the AI suggestions need.
 * The user fixes it in Instant, so the page shows its own message. A subclass, so code that catches InstantApiError
 * still catches it.
 */
export class InstantNoSubscriptionError extends InstantApiError {}

function getBaseUrl(): string {
  const url = process.env.INSTANT_API_URL;
  if (!url) {
    throw new Error("INSTANT_API_URL is missing. Add INSTANT_API_URL=https://api.preview.getinstant.io to .env.local.");
  }
  return url;
}

/**
 * Sends a request to the Instant API and returns the JSON body (undefined for 204 No Content). A FormData body is
 * sent as multipart, with the boundary fetch sets itself.
 * Instant reads the organization from the token, so the app never sends an organization id.
 * Throws InstantNoSubscriptionError on 402, and InstantApiError for any other error status.
 */
export async function instantFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const { getToken } = await auth();
  // The default session token. Instant checks it against its own Clerk instance, so no JWT template.
  const token = await getToken();

  const res = await fetch(`${getBaseUrl()}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      Authorization: `Bearer ${token}`,
      ...init?.headers,
    },
    cache: "no-store",
  });

  if (res.status === 402) throw new InstantNoSubscriptionError(res.status, await res.text());
  if (!res.ok) throw new InstantApiError(res.status, await res.text());
  // A DELETE can answer 204 without a body.
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
