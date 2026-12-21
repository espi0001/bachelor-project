/**
 * Parts shared by the product page's dialogs: the dialog's styling, how to open one from outside, the step list, the
 * status of one image while generating or upscaling, the time-left estimate, and whether a result saved a draft.
 */

import type { GenerateImageResult } from "@/app/products/[id]/actions";
import { Badge } from "@/components/ui/badge";

/** Opens a dialog from outside it, e.g. from the "Improve images" menu. Passed to the dialog as its `ref`. */
export type DialogHandle = { open: () => void };

export type DialogStatus = "choosing" | "generating" | "approving";

/** Whether a dialog generates new images or upscales existing ones. Only changes the words shown while it works. */
export type DialogKind = "generate" | "upscale";

const STEPS: { status: DialogStatus; label: Record<DialogKind, string> }[] = [
  { status: "choosing", label: { generate: "Choose", upscale: "Choose" } },
  { status: "generating", label: { generate: "Generate", upscale: "Upscale" } },
  { status: "approving", label: { generate: "Approve", upscale: "Approve" } },
];

const IN_PROGRESS_LABELS: Record<DialogKind, string> = { generate: "Generating …", upscale: "Upscaling …" };

// Mobile: a full-screen drawer. h-dvh, not h-screen, so the footer is not hidden behind the browser's toolbar,
// and max-h/max-w-none because the browser's own dialog styles keep a margin to the window edge.
// sm and up: one fixed size for every step, so the dialog does not jump. The width keeps the approval cards side by side.
// open:flex, not flex: a plain display class would override the browser hiding the closed dialog.
// overflow-y-auto only matters on very low screens, where even the fixed parts do not fit.
//
// The drawer slides up on open and down on close, in CSS only: starting: gives the open position to slide from,
// and transition-discrete keeps the dialog on screen (display, overlay) until the slide down is done.
// Firefox does not support the overlay transition yet, so it closes without sliding. No slide with reduced motion.
export const DIALOG_CLASS_NAME = [
  "m-0 h-dvh max-h-none w-full max-w-none flex-col overflow-y-auto bg-surface light-surface p-4 text-primary backdrop:bg-black/40 open:flex",
  "sm:m-auto sm:h-[min(48rem,calc(100dvh-4rem))] sm:max-w-4xl sm:rounded-xl sm:p-8 sm:shadow-xl",
  "max-sm:motion-safe:transition-[translate,display,overlay] max-sm:motion-safe:transition-discrete",
  "max-sm:motion-safe:duration-300 max-sm:motion-safe:ease-[cubic-bezier(0.76,0,0.24,1)]",
  "max-sm:not-open:translate-y-full max-sm:starting:open:translate-y-full",
].join(" ");

/** The three steps at the top of the dialog, with the current one highlighted. */
export function StepList({ current, kind }: { current: DialogStatus; kind: DialogKind }) {
  return (
    <ol aria-label="Steps" className="mb-4 flex shrink-0 flex-wrap gap-1.5 sm:mb-6 sm:gap-2">
      {STEPS.map((step, i) => {
        const isCurrent = step.status === current;
        return (
          <li
            key={step.status}
            aria-current={isCurrent ? "step" : undefined}
            // Smaller on mobile, so all three steps fit on one line.
            className={`rounded-full px-2.5 py-1 typography-label-sm sm:px-3 sm:typography-label ${
              isCurrent ? "bg-zinc-800 text-white dark:bg-zinc-100 dark:text-zinc-900" : "bg-subtle text-secondary"
            }`}
          >
            {i + 1}&nbsp; {step.label[kind]}
          </li>
        );
      })}
    </ol>
  );
}

/** The status at the end of a row in the generate step: done, failed, generating or upscaling now, or waiting. */
export function GenerateStatus({
  result,
  isCurrent,
  kind,
}: {
  result: { ok: boolean } | undefined;
  isCurrent: boolean;
  kind: DialogKind;
}) {
  if (result?.ok) return <Badge variant="success">Done</Badge>;
  if (result) return <Badge variant="error">Failed</Badge>;
  if (isCurrent) return <Badge variant="warning">{IN_PROGRESS_LABELS[kind]}</Badge>;
  return <span className="typography-body-sm text-secondary">In queue</span>;
}

/** Whether the result saved a draft, which then waits on /approval, even if its preview link failed. */
export function isSaved(result: GenerateImageResult): boolean {
  return result.ok || result.saved === true;
}

/** Guesses the time left from the average time per image so far. Null when nothing is left. */
export function estimateTimeLeft(elapsedMs: number, done: number, total: number): string | null {
  const left = total - done;
  if (left === 0) return null;
  const secondsLeft = (elapsedMs / done / 1000) * left;
  return secondsLeft < 60 ? "less than a minute left" : `approx. ${Math.round(secondsLeft / 60)} min. left`;
}
