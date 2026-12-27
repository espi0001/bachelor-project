/** Settings of "Sync with Instant" that both the browser (which sends the batches) and the server (which checks them) read. */

/**
 * How many products one batch checks. A few seconds per batch; the image downloads for the single-color check stop
 * after DOWNLOAD_BUDGET_MS in image-check.ts, so no request comes near a time limit.
 */
export const SYNC_BATCH_SIZE = 20;
