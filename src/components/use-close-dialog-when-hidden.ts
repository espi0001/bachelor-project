'use client';
/** Closes a modal dialog when its page is left, so it does not stay open on top of the next page. */

import { useLayoutEffect, type RefObject } from "react";

/**
 * With cacheComponents, Next.js hides the page the user leaves with React's <Activity> instead of removing it. A dialog
 * opened with showModal() stays in the browser's top layer even when its page is hidden, so it stays on screen and
 * keeps the new page inert. The cleanup runs when Activity hides the page (and on unmount), so the dialog closes first.
 * Docs: node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md
 */
export function useCloseDialogWhenHidden(dialogRef: RefObject<HTMLDialogElement | null>): void {
  useLayoutEffect(() => {
    // Read now: React may have detached the ref by the time the cleanup runs.
    const dialog = dialogRef.current;
    return () => dialog?.close();
  }, [dialogRef]);
}
