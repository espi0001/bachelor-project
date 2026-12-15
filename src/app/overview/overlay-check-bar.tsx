'use client';
/**
 * The overview's overlay check bar: how many main images the local AI model (Ollama) has not checked yet, the button
 * that starts the check, and its progress with the time left. The run itself is in OverlayCheckProvider.
 */

import { useOverlayCheck, type OverlayCheckState } from "@/components/overlay-check/overlay-check-provider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

type OverlayCheckBarProps = {
  /** Synced products whose main image has no answer yet. */
  uncheckedCount: number;
  /** Products whose main image the model found promotional text, a watermark or an added logo on. */
  foundCount: number;
};

/** "about 3 min left", rounded up so it never says 0 while images are left. */
function timeLeft(ms: number): string {
  const minutes = Math.ceil(ms / 60_000);
  if (minutes <= 1) return "less than a minute left";
  if (minutes < 60) return `about ${minutes} min left`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return `about ${hours} h${rest > 0 ? ` ${rest} min` : ""} left`;
}

function progressText(state: OverlayCheckState & { status: "checking" }): string {
  if (state.total === 0) return "Finding the images to check…";
  const time = state.msLeft === null ? "working out the time left" : timeLeft(state.msLeft);
  return `Checking ${state.checked} of ${state.total} · ${time}`;
}

export function OverlayCheckBar({ uncheckedCount, foundCount }: OverlayCheckBarProps) {
  const { state, start } = useOverlayCheck();
  const isChecking = state.status === "checking";
  const hasNothingToCheck = uncheckedCount === 0;

  return (
    <Card
      as="section"
      aria-label="Overlay check"
      className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex flex-col gap-1">
        <p className="typography-body text-primary dark:text-zinc-100">
          Overlay check (local AI test){foundCount > 0 && ` · ${foundCount} with overlays found`}
        </p>
        <p className="typography-body-sm text-secondary dark:text-zinc-400">
          An AI model on this computer looks for promotional text, watermarks and added logos on each main image. It
          takes a few seconds per image, so a full check can take a long time. It keeps going on other pages, but stops
          if you close this tab.
        </p>
        {isChecking && (
          <p className="typography-body-sm text-primary dark:text-zinc-100">{progressText(state)}</p>
        )}
        {state.status === "done" && (
          <p className="typography-body-sm text-secondary dark:text-zinc-400">
            Checked {state.total} image{state.total === 1 ? "" : "s"}.
            {state.failed > 0 && ` ${state.failed} could not be checked and are tried again next time.`}
          </p>
        )}
        {state.status === "failed" && (
          <p role="alert" className="typography-body-sm text-error dark:text-red-400">
            {state.error}
          </p>
        )}
        {/* Always there, so a screen reader announces the start and the end, but not every image. */}
        <p aria-live="polite" className="sr-only">
          {isChecking && "Checking images for overlays…"}
          {state.status === "done" && "Overlay check finished."}
        </p>
      </div>
      <div className="flex flex-col gap-1 sm:items-end">
        {hasNothingToCheck && !isChecking && (
          <p id="overlay-check-up-to-date" className="typography-body-sm text-secondary dark:text-zinc-400">
            Every synced main image is checked.
          </p>
        )}
        <Button
          variant="secondary"
          onClick={start}
          disabled={isChecking || hasNothingToCheck}
          aria-describedby={hasNothingToCheck ? "overlay-check-up-to-date" : undefined}
        >
          {isChecking ? "Checking…" : `Check ${uncheckedCount} main image${uncheckedCount === 1 ? "" : "s"}`}
        </Button>
      </div>
    </Card>
  );
}
