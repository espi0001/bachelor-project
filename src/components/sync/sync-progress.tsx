'use client';
/** A one-line status of "Sync with Instant" for the navigation, so the user sees the sync running on every page. */

import { useSync } from "./sync-provider";

export function SyncProgress() {
  const { state } = useSync();

  // aria-live is on an element that is always there, so a screen reader announces each change.
  return (
    <p aria-live="polite" className="typography-body-sm text-secondary dark:text-zinc-400">
      {state.status === "syncing" &&
        (state.total === 0 ? "Finding products to check…" : `Syncing… ${state.checked} of ${state.total}`)}
      {state.status === "done" && "Sync complete"}
      {state.status === "failed" && "Sync stopped"}
    </p>
  );
}
