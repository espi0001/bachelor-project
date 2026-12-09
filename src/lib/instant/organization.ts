/**
 * The Instant organization the signed-in user's session token belongs to. Instant reads it from the token's `o.id`
 * claim, so it is always the active Clerk organization.
 */

import "server-only";
import { instantFetch } from "./client";

export type InstantOrganization = { id: string; name: string; slug: string };

/** Throws InstantApiError if Instant does not answer, e.g. 401 when the token is not accepted. */
export async function getInstantOrganization(): Promise<InstantOrganization> {
  const { data } = await instantFetch<{ data: InstantOrganization }>("/platform/organization");
  return { id: data.id, name: data.name, slug: data.slug };
}
