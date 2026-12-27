'use client';
/**
 * The overview's sync bar: when the images were last checked, what changed in Instant since then, and the
 * "Sync with Instant" button. The sync itself runs in SyncProvider, so it keeps going on other pages.
 */

import { useSync } from "@/components/sync/sync-provider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

type SyncBarProps = {
  /** Already formatted on the server, in the shop's time zone. Null if the organization never finished a sync. */
  lastChecked: string | null;
  newCount: number;
  changedCount: number;
  /** Products with an image the last check could not download. The next sync tries them again. */
  failedCount: number;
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

// Its own line: these did not change since the last check, the check itself could not finish.
function failedSummary(failedCount: number): string | null {
  if (failedCount === 0) return null;
  const products = `${failedCount} product${failedCount === 1 ? "" : "s"}`;
  return `${products} with images that could not be checked. Sync to try again.`;
}

export function SyncBar({ lastChecked, newCount, changedCount, failedCount, isLastSyncUnfinished }: SyncBarProps) {
  const { state, isRefreshing, start } = useSync();
  // Failed checks count too, or a sync with only those left would say "up to date" and disable the button.
  const toCheck = newCount + changedCount + failedCount;
  // Right after a sync the counts are still the old ones until the page has refreshed, so the bar waits for that
  // instead of offering a sync that would find nothing to do.
  const isBusy = state.status === "syncing" || isRefreshing;
  const isUpToDate = toCheck === 0 && !isLastSyncUnfinished;
  // Before the first sync every product is new, so "new since the last check" would not make sense.
  const summary = lastChecked ? changeSummary(newCount, changedCount) : null;
  const failedText = lastChecked ? failedSummary(failedCount) : null;

  let label = "Sync with Instant";
  if (isRefreshing) label = "Updating results…";
  else if (state.status === "syncing") label = state.total === 0 ? "Syncing…" : `Syncing… ${state.checked} of ${state.total}`;
  else if (isLastSyncUnfinished && toCheck > 0) label = `Continue sync (${toCheck} left)`;

  return (
    <Card
      as="section"
      aria-label="Sync with Instant"
      className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex flex-col gap-1">
        <p className="typography-body text-primary dark:text-zinc-100">
          {lastChecked
            ? `Last checked ${lastChecked}`
            : "Not checked yet. Sync with Instant to check the images of every product."}
        </p>
        {summary && <p className="typography-body-sm text-secondary dark:text-zinc-400">{summary}</p>}
        {failedText && <p className="typography-body-sm text-secondary dark:text-zinc-400">{failedText}</p>}
        {isLastSyncUnfinished && !isBusy && (
          <p className="typography-body-sm text-secondary dark:text-zinc-400">The last sync did not finish.</p>
        )}
        {state.status === "failed" && (
          <p role="alert" className="typography-body-sm text-error dark:text-red-400">
            {state.error}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1 sm:items-end">
        {isUpToDate && !isBusy && (
          <p id="sync-up-to-date" className="typography-body-sm text-secondary dark:text-zinc-400">
            Every product is up to date.
          </p>
        )}
        <Button
          variant="secondary"
          onClick={start}
          disabled={isBusy || isUpToDate}
          aria-describedby={isUpToDate ? "sync-up-to-date" : undefined}
        >
          {label}
        </Button>
      </div>
    </Card>
  );
}
