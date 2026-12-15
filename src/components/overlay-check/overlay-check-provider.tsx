'use client';
/**
 * Runs the overview's overlay check (local AI, Ollama) in the browser, one main image at a time, and shares its
 * progress with the whole app. In the root layout, like SyncProvider, so it keeps going while the user moves around.
 */

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { beginOverlayCheck, checkProductOverlays } from "@/app/overview/overlay-check-actions";

export type OverlayCheckState =
  | { status: "idle" }
  | {
      status: "checking";
      checked: number;
      total: number;
      /** Milliseconds left, from the average time per image so far. Null until the first image is done. */
      msLeft: number | null;
    }
  | { status: "done"; total: number; failed: number }
  | { status: "failed"; checked: number; total: number; error: string };

type OverlayCheckContextValue = {
  state: OverlayCheckState;
  /** Starts a run, or continues a stopped one: images already answered are skipped. Does nothing while one runs. */
  start: () => void;
};

// The overview reads the stored answers on the server. Refreshing after every image would ask Instant for the whole
// product list every few seconds, so the page is refreshed now and then, and once at the end.
const REFRESH_EVERY = 10;

const OverlayCheckContext = createContext<OverlayCheckContextValue | null>(null);

export function OverlayCheckProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<OverlayCheckState>({ status: "idle" });
  // A ref, not state, so a double click cannot start two loops before React re-renders.
  const isRunning = useRef(false);

  const start = useCallback(async () => {
    if (isRunning.current) return;
    isRunning.current = true;
    setState({ status: "checking", checked: 0, total: 0, msLeft: null });

    let done = 0;
    let total = 0;
    try {
      const begun = await beginOverlayCheck();
      if (!begun.ok) {
        setState({ status: "failed", checked: 0, total: 0, error: begun.error });
        return;
      }

      total = begun.productIds.length;
      setState({ status: "checking", checked: 0, total, msLeft: null });
      const startedAt = Date.now();
      let failed = 0;

      // One at a time: Ollama runs one image at a time anyway, and each request stays a few seconds long.
      for (const productId of begun.productIds) {
        const step = await checkProductOverlays(productId);
        if (!step.ok) {
          // The images before this one stay answered. Starting again continues from here.
          setState({ status: "failed", checked: done, total, error: step.error });
          router.refresh();
          return;
        }
        if (step.outcome === "failed") failed++;
        done++;
        const msPerImage = (Date.now() - startedAt) / done;
        setState({ status: "checking", checked: done, total, msLeft: Math.round(msPerImage * (total - done)) });
        if (done % REFRESH_EVERY === 0) router.refresh();
      }

      setState({ status: "done", total, failed });
      router.refresh();
    } catch (e) {
      // A server action can also fail on the network, e.g. when the connection drops.
      console.error("The overlay check stopped:", e);
      setState({
        status: "failed",
        checked: done,
        total,
        error: "The connection was lost. Start the check again to continue.",
      });
    } finally {
      isRunning.current = false;
    }
  }, [router]);

  // Closing or reloading the tab would stop the loop, so the browser asks first.
  const isChecking = state.status === "checking";
  useEffect(() => {
    if (!isChecking) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isChecking]);

  return (
    <OverlayCheckContext value={{ state, start: () => void start() }}>{children}</OverlayCheckContext>
  );
}

/** The current overlay check run and how to start one. Must be used inside OverlayCheckProvider. */
export function useOverlayCheck(): OverlayCheckContextValue {
  const value = useContext(OverlayCheckContext);
  if (!value) throw new Error("useOverlayCheck must be used inside OverlayCheckProvider (src/app/layout.tsx).");
  return value;
}
