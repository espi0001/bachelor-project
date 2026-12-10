'use client';
/** A small message in the bottom-right corner that says "Sync with shop" has finished. */

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { StatusIcon } from "@/components/ui/status-icon";
import { useSync, type SyncState } from "./sync-provider";

// Long enough to read the message, short enough that it does not cover the page for long.
const AUTO_HIDE_MS = 6000;

export function SyncToast() {
  const { state } = useSync();
  // Each sync gives a new state object, so a dismissed toast opens again for the next finished sync.
  const [dismissedSyncState, setDismissedSyncState] = useState<SyncState | null>(null);
  // Hover or keyboard focus pauses the auto-hide (WCAG 2.2.1), and the close button never vanishes while focused.
  const [isPaused, setIsPaused] = useState(false);
  const isOpen = state.status === "done" && dismissedSyncState !== state;

  useEffect(() => {
    if (!isOpen || isPaused) return;
    const timer = setTimeout(() => setDismissedSyncState(state), AUTO_HIDE_MS);
    return () => clearTimeout(timer);
  }, [isOpen, isPaused, state]);

  // The status region is always there, so a screen reader announces the message when it appears.
  return (
    <div role="status" className="fixed right-4 bottom-4 z-50">
      {isOpen && (
        <div
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
          onFocus={() => setIsPaused(true)}
          onBlur={() => setIsPaused(false)}
          className="flex items-center gap-3 rounded-lg border border-default bg-surface py-2.5 pr-2.5 pl-4 shadow-modal dark:border-white/15 dark:bg-zinc-900"
        >
          <StatusIcon variant="success" />
          <p className="typography-body-sm text-primary dark:text-zinc-100">Sync completed</p>
          <Button
            variant="tertiary"
            icon="close"
            aria-label="Close message"
            onClick={() => {
              setDismissedSyncState(state);
              setIsPaused(false);
            }}
            className="p-1"
          />
        </div>
      )}
    </div>
  );
}
