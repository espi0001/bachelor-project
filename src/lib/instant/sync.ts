/** Settings of "Sync with Instant" that both the browser (which sends the batches) and the server (which checks them) read. */

/**
 * How many products one batch checks. About 2 seconds per batch before the pixel check, which adds one image download
 * per image. Lower it if a batch comes near the time limit.
 */
export const SYNC_BATCH_SIZE = 20;
