"use client";
/**
 * A button under the main image that asks the local AI model (Ollama) whether the image has promotional text, a
 * watermark or an added logo, and lists what it found. Proof of concept: only shown where OLLAMA_URL is set.
 */

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ErrorMessage } from "@/components/ui/error-message";
import { StatusIcon } from "@/components/ui/status-icon";
import type { OverlayCheck as OverlayCheckKind, OverlayResult } from "@/lib/ollama/client";
import { checkMainImageOverlays } from "./actions";

// Worded as the requirement, like the requirements panel, so each row reads right whether it passes or not.
const CHECK_LABELS: Record<OverlayCheckKind, string> = {
  promotionalOverlay: "No promotional text, prices or badges",
  watermark: "No watermark",
  addedLogo: "No added logo",
};
const CHECK_ORDER: OverlayCheckKind[] = ["promotionalOverlay", "watermark", "addedLogo"];

export function OverlayCheck({
  productId,
  storedResult,
}: {
  productId: string;
  /** The saved answer for the current main image, e.g. from the overview's run, or null if it was never checked. */
  storedResult: OverlayResult | null;
}) {
  const router = useRouter();
  const [result, setResult] = useState<OverlayResult | null>(storedResult);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function runCheck() {
    startTransition(async () => {
      setError(null);
      const answer = await checkMainImageOverlays(productId);
      if (answer.ok) {
        setResult(answer.result);
        // The answer is saved, so the page's status and issue lines are rendered again with it.
        router.refresh();
      } else {
        setResult(null);
        setError(answer.error);
      }
    });
  }

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-default p-4 dark:border-white/15">
      <div>
        <h4 className="typography-label">Overlays (local AI test)</h4>
        <p className="typography-caption-sm text-secondary dark:text-zinc-400">
          Google rejects main images with promotional text, watermarks or added logos. The image is checked by an AI
          model on this computer and can be wrong.
        </p>
      </div>

      <div>
        <Button variant="secondary" onClick={runCheck} disabled={isPending}>
          {isPending ? "Checking…" : result ? "Check again" : "Check main image"}
        </Button>
      </div>

      <div aria-live="polite" className="flex flex-col gap-3">
        {isPending && (
          <p className="typography-body-sm text-secondary dark:text-zinc-400">
            Checking the image. The first check can take up to a minute while the model loads.
          </p>
        )}
        {error && <ErrorMessage>{error}</ErrorMessage>}
        {result && !isPending && (
          <ul role="list" className="flex flex-col gap-2">
            {CHECK_ORDER.map((check) => {
              const finding = result[check];
              return (
                <li key={check} className="flex items-start gap-2">
                  <span className="mt-0.5">
                    <StatusIcon variant={finding.found ? "warning" : "success"} />
                  </span>
                  <span className="flex flex-col">
                    <span className="typography-body-sm">{CHECK_LABELS[check]}</span>
                    {finding.found && finding.evidence && (
                      <span className="typography-caption-sm text-secondary dark:text-zinc-400">
                        {finding.evidence}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
