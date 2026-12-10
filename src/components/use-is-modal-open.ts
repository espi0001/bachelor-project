'use client';
/** Tells a message in the corner whether a modal dialog is open, so it can wait until the dialog closes. */

import { useCallback, useSyncExternalStore } from "react";

const MODAL_CHECK_MS = 250;

/**
 * True while a modal dialog is open. The modal makes everything outside it inert, so a message outside it could not be
 * read, announced or closed meanwhile. Checks only while `isEnabled` is true and the calling component is mounted, so a
 * message with nothing to show costs nothing.
 */
export function useIsModalOpen(isEnabled = true): boolean {
  // The dialogs have no shared open or close event, so check often.
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!isEnabled) return () => {};
      const timer = setInterval(onChange, MODAL_CHECK_MS);
      return () => clearInterval(timer);
    },
    [isEnabled],
  );
  return useSyncExternalStore(subscribe, isModalDialogOpen, () => false);
}

function isModalDialogOpen() {
  return document.querySelector("dialog:modal") !== null;
}
