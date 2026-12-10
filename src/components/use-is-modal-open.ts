'use client';
/** Tells a message in the corner whether a modal dialog is open, so it can wait until the dialog closes. */

import { useSyncExternalStore } from "react";

const MODAL_CHECK_MS = 250;

/**
 * True while a modal dialog is open. The modal makes everything outside it inert, so a message outside it could not be
 * read, announced or closed meanwhile. Only checks while the calling component is mounted.
 */
export function useIsModalOpen(): boolean {
  return useSyncExternalStore(subscribeToModalChecks, isModalDialogOpen, () => false);
}

// The dialogs have no shared open or close event, so check often.
function subscribeToModalChecks(onChange: () => void) {
  const timer = setInterval(onChange, MODAL_CHECK_MS);
  return () => clearInterval(timer);
}

function isModalDialogOpen() {
  return document.querySelector("dialog:modal") !== null;
}
