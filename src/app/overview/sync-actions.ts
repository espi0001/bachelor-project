'use server';
/**
 * Server actions for "Sync with Instant": start a sync, check one batch of products, and mark the sync as finished.
 * The browser calls checkBatch again and again, so no single request runs long enough to hit a time limit.
 */

import { auth } from "@clerk/nextjs/server";
import { sql } from "@/lib/db";
import { InstantApiError } from "@/lib/instant/client";
import {
  checkProducts,
  finishSync,
  getStoredImageChecks,
  productsNeedingCheck,
  startSync,
} from "@/lib/instant/image-check";
import { listInstantProducts } from "@/lib/instant/products";
import { isInstantProductId } from "@/lib/instant/product-id";
import { SYNC_BATCH_SIZE } from "@/lib/instant/sync";

export type BeginSyncResult =
  | { ok: true; syncId: string; productIds: string[] }
  | { ok: false; error: string };

export type SyncStepResult = { ok: true } | { ok: false; error: string };

const INSTANT_ERROR = "Instant did not answer. Try again in a moment.";

/**
 * Works out which products need a check (new, or with changed images), records the start of a sync, and returns the
 * products for the browser to send back in batches. A stopped sync left its unchecked products out of date, so
 * starting again simply continues it.
 */
export async function beginSync(): Promise<BeginSyncResult> {
  try {
    const { orgId } = await auth();
    if (!orgId) return { ok: false, error: "Select an organization first." };

    const [products, stored] = await Promise.all([listInstantProducts(), getStoredImageChecks(orgId)]);
    const needs = await productsNeedingCheck(products, stored);
    const productIds = [...needs.keys()];

    const syncId = await startSync(orgId, productIds.length);
    return { ok: true, syncId, productIds };
  } catch (e) {
    console.error("Starting a sync failed:", e);
    return { ok: false, error: e instanceof InstantApiError ? INSTANT_ERROR : "The sync could not start. Try again." };
  }
}

/**
 * Checks one batch of products and saves what it found. The ids come from the browser, so each must be a UUID, and
 * Instant only returns images of products in the organization of the token: another organization's product fails.
 */
export async function checkBatch(syncIdFromBrowser: string, productIdsFromBrowser: string[]): Promise<SyncStepResult> {
  if (
    !Array.isArray(productIdsFromBrowser) ||
    productIdsFromBrowser.length === 0 ||
    productIdsFromBrowser.length > SYNC_BATCH_SIZE ||
    !productIdsFromBrowser.every((id) => typeof id === "string" && isInstantProductId(id))
  ) {
    return { ok: false, error: "Invalid products." };
  }

  try {
    const { orgId } = await auth();
    if (!orgId) return { ok: false, error: "Select an organization first." };

    // The sync must be this organization's, and still running.
    const [sync] = await sql<{ id: string }[]>`
      SELECT id FROM product_sync
      WHERE id = ${String(syncIdFromBrowser)} AND auth_org_id = ${orgId} AND finished_at IS NULL
    `;
    if (!sync) return { ok: false, error: "The sync was not found. Start it again." };

    await checkProducts(orgId, productIdsFromBrowser);
    return { ok: true };
  } catch (e) {
    console.error(`Checking a batch of sync ${syncIdFromBrowser} failed:`, e);
    return { ok: false, error: e instanceof InstantApiError ? INSTANT_ERROR : "The products could not be checked." };
  }
}

/** Marks the sync as finished, so the overview shows it as the last complete check. */
export async function endSync(syncIdFromBrowser: string): Promise<SyncStepResult> {
  try {
    const { orgId } = await auth();
    if (!orgId) return { ok: false, error: "Select an organization first." };

    const finished = await finishSync(orgId, String(syncIdFromBrowser));
    return finished ? { ok: true } : { ok: false, error: "The sync was not found." };
  } catch (e) {
    console.error(`Finishing sync ${syncIdFromBrowser} failed:`, e);
    return { ok: false, error: "The sync could not be finished. Try again." };
  }
}
