'use client';
/** Tells screen reader users that "Sync with Instant" started, finished or stopped. It is not visible. */

import { useSync } from "./sync-provider";

export function SyncProgress() {
  const { state } = useSync();

  // aria-live is on an element that is always there, so a screen reader announces each change.
  // No per-product count: announcing every product would flood the screen reader.
  return (
    <p aria-live="polite" className="sr-only">
      {state.status === "syncing" && "Syncing with Instant…"}
      {state.status === "done" && "Sync complete"}
      {state.status === "failed" && "Sync stopped"}
    </p>
  );
}
