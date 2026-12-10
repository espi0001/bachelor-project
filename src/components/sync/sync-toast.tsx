'use client';
/** A small message in the bottom-right corner that says "Sync with shop" has finished. */

import { useEffect, useEffectEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { StatusIcon } from "@/components/ui/status-icon";
import { useSync, type SyncState } from "./sync-provider";

// Long enough to read the message, short enough that it does not cover the page for long.
const AUTO_HIDE_MS = 6000;
const MODAL_CHECK_MS = 250;

export function SyncToast() {
  const { state } = useSync();
  // Each sync gives a new state object, so a dismissed toast opens again for the next finished sync.
  const [dismissedSyncState, setDismissedSyncState] = useState<SyncState | null>(null);
  const isOpen = state.status === "done" && dismissedSyncState !== state;

  // The status region is always there, so a screen reader announces the message when it appears.
  return (
    <div role="status" className="fixed right-4 bottom-4 z-50">
      {isOpen && <SyncToastCard onDismiss={() => setDismissedSyncState(state)} />}
    </div>
  );
}

/**
 * The visible message. Its own component, so the hover and focus state is thrown away whenever the toast closes,
 * also when a new sync removes it without a mouseleave or blur.
 */
function SyncToastCard({ onDismiss }: { onDismiss: () => void }) {
  // Hover or keyboard focus pauses the auto-hide (WCAG 2.2.1), and the close button never vanishes while focused.
  // Two flags, so leaving with the mouse does not restart the timer while the close button still has focus.
  const [isHovered, setIsHovered] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const isPaused = isHovered || isFocused;
  // An Effect Event, so a new onDismiss from a parent render does not restart the timer.
  const dismiss = useEffectEvent(onDismiss);

  useEffect(() => {
    if (isPaused) return;
    // An open modal dialog makes the toast inert and covers it, so the user cannot read it. The dialogs have no shared
    // open event, so check often and start the full time again while a modal is open.
    let hideAt = Date.now() + AUTO_HIDE_MS;
    const timer = setInterval(() => {
      if (document.querySelector("dialog:modal")) hideAt = Date.now() + AUTO_HIDE_MS;
      else if (Date.now() >= hideAt) dismiss();
    }, MODAL_CHECK_MS);
    return () => clearInterval(timer);
  }, [isPaused]);

  return (
    <div
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setIsFocused(true)}
      onBlur={() => setIsFocused(false)}
      className="flex items-center gap-3 rounded-lg border border-default bg-surface py-2.5 pr-2.5 pl-4 shadow-modal dark:border-white/15 dark:bg-zinc-900"
    >
      <StatusIcon variant="success" />
      <p className="typography-body-sm text-primary dark:text-zinc-100">Sync completed</p>
      <Button variant="tertiary" icon="close" aria-label="Close message" onClick={onDismiss} className="p-1" />
    </div>
  );
}
