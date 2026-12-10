'use client';
/**
 * The overview's sync bar: when the images were last checked, what changed in Instant since then, and the
 * "Sync with Instant" button. The sync itself runs in SyncProvider, so it keeps going on other pages.
 */

import { useSync } from "@/components/sync/sync-provider";
import { Button } from "@/components/ui/button";

type SyncBarProps = {
  /** Already formatted on the server, in the shop's time zone. Null if the organization never finished a sync. */
  lastChecked: string | null;
  newCount: number;
  changedCount: number;
  /** True when the newest sync never reached the end (the tab was closed), or someone else is syncing right now. */
  isLastSyncUnfinished: boolean;
};

function changeSummary(newCount: number, changedCount: number): string | null {
  const parts = [
    newCount > 0 ? `${newCount} new product${newCount === 1 ? "" : "s"}` : null,
    changedCount > 0 ? `${changedCount} with changed images` : null,
  ].filter(Boolean);
  return parts.length > 0 ? `${parts.join(" and ")} since the last check.` : null;
}

export function SyncBar({ lastChecked, newCount, changedCount, isLastSyncUnfinished }: SyncBarProps) {
  const { state, start } = useSync();
  const toCheck = newCount + changedCount;
  const isSyncing = state.status === "syncing";
  const isUpToDate = toCheck === 0 && !isLastSyncUnfinished;
  // Before the first sync every product is new, so "new since the last check" would not make sense.
  const summary = lastChecked ? changeSummary(newCount, changedCount) : null;

  let label = "Sync with Instant";
  if (isSyncing) label = state.total === 0 ? "Syncing…" : `Syncing… ${state.checked} of ${state.total}`;
  else if (isLastSyncUnfinished && toCheck > 0) label = `Continue sync (${toCheck} left)`;

  return (
    <section
      aria-label="Sync with Instant"
      className="flex flex-col gap-3 rounded-lg border border-default bg-surface p-4 sm:flex-row sm:items-center sm:justify-between dark:border-white/15 dark:bg-zinc-950"
    >
      <div className="flex flex-col gap-1">
        <p className="typography-body text-primary dark:text-zinc-100">
          {lastChecked
            ? `Last checked ${lastChecked}`
            : "Not checked yet. Sync with Instant to check the images of every product."}
        </p>
        {summary && <p className="typography-body-sm text-secondary dark:text-zinc-400">{summary}</p>}
        {isLastSyncUnfinished && !isSyncing && (
          <p className="typography-body-sm text-secondary dark:text-zinc-400">The last sync did not finish.</p>
        )}
        {state.status === "failed" && (
          <p role="alert" className="typography-body-sm text-error dark:text-red-400">
            {state.error}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1 sm:items-end">
        {isUpToDate && !isSyncing && (
          <p id="sync-up-to-date" className="typography-body-sm text-secondary dark:text-zinc-400">
            Every product is up to date.
          </p>
        )}
        <Button
          variant="secondary"
          onClick={start}
          disabled={isSyncing || isUpToDate}
          aria-describedby={isUpToDate ? "sync-up-to-date" : undefined}
        >
          {label}
        </Button>
      </div>
    </section>
  );
}
