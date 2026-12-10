'use client';
/** A button on an approval card that runs a server action (Approve, Reject, Undo, Generate again) and shows an error if it fails. */

import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { ButtonVariant } from "@/components/ui/button-styles";

/** The shape every action's result shares. A success may carry more, e.g. the new image link from Generate again. */
type ActionResult = { ok: true } | { ok: false; error: string };

type ActionButtonProps<Result extends ActionResult> = {
  /** A server action with the image ID already bound, e.g. `approveImage.bind(null, imageId)`. */
  action: () => Promise<Result>;
  variant: ButtonVariant;
  label: string;
  /** Shown while the action runs, e.g. "Rejecting…". */
  pendingLabel: string;
  /** Called with the result, for callers that keep their own state (the card and the generate dialog). */
  onResult?: (result: Result) => void;
  /** Called when the action starts and when it ends, so the card can disable its other buttons meanwhile. */
  onPendingChange?: (isPending: boolean) => void;
  /** True when the image's outcome no longer allows this action, e.g. Approve on a rejected image. */
  disabled?: boolean;
};

export function ActionButton<Result extends ActionResult>({
  action,
  variant,
  label,
  pendingLabel,
  onResult,
  onPendingChange,
  disabled = false,
}: ActionButtonProps<Result>) {
  // Plain state, not useTransition: while an async transition runs, React holds back every other transition until it
  // ends. Link navigation is a transition, so the user could not leave the page during a slow Generate again.
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run() {
    setError(null);
    setIsPending(true);
    onPendingChange?.(true);
    try {
      const result = await action();
      // Widened to the shared shape, because TypeScript does not narrow a generic type on `ok`.
      const checked: ActionResult = result;
      if (!checked.ok) setError(checked.error);
      onResult?.(result);
    } catch {
      // The call itself failed (e.g. lost connection or the app was redeployed).
      setError("Could not reach the server. Try again.");
    } finally {
      setIsPending(false);
      onPendingChange?.(false);
    }
  }

  return (
    <>
      <Button variant={variant} onClick={run} disabled={disabled || isPending}>
        {isPending ? pendingLabel : label}
      </Button>
      {error && (
        <p role="alert" className="typography-caption text-error">
          {error}
        </p>
      )}
    </>
  );
}
