'use client';
/**
 * Runs "Sync with Instant" in the browser and shares its progress with the whole app. It sits in the root layout, which
 * stays mounted between pages, so the sync keeps going while the user moves around. Only closing the tab stops it.
 */

import { createContext, useCallback, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { beginSync, checkBatch, endSync } from "@/app/overview/sync-actions";
import { SYNC_BATCH_SIZE } from "@/lib/instant/sync";

export type SyncState =
  | { status: "idle" }
  | { status: "syncing"; checked: number; total: number }
  | { status: "done"; total: number }
  | { status: "failed"; checked: number; total: number; error: string };

type SyncContextValue = {
  state: SyncState;
  /**
   * True after a sync while the page fetches the new result from the server. Until then the overview still shows the
   * counts from before the sync.
   */
  isRefreshing: boolean;
  /** Starts a sync, or continues a stopped one. Does nothing while a sync runs. */
  start: () => void;
};

const SyncContext = createContext<SyncContextValue | null>(null);

export function SyncProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<SyncState>({ status: "idle" });
  // A transition, so isRefreshing stays true until the refreshed page is on screen, not only until it was requested.
  const [isRefreshing, startRefresh] = useTransition();
  const refresh = useCallback(() => startRefresh(() => router.refresh()), [router]);
  // A ref, not state, so a double click cannot start two loops before React re-renders.
  const isRunning = useRef(false);

  const start = useCallback(async () => {
    if (isRunning.current) return;
    isRunning.current = true;
    setState({ status: "syncing", checked: 0, total: 0 });

    try {
      const begun = await beginSync();
      if (!begun.ok) {
        setState({ status: "failed", checked: 0, total: 0, error: begun.error });
        return;
      }

      const { syncId, productIds } = begun;
      const total = productIds.length;
      setState({ status: "syncing", checked: 0, total });

      for (let i = 0; i < total; i += SYNC_BATCH_SIZE) {
        const batch = productIds.slice(i, i + SYNC_BATCH_SIZE);
        const result = await checkBatch(syncId, batch);
        if (!result.ok) {
          // The products before this batch stay checked. Starting again continues from here.
          setState({ status: "failed", checked: i, total, error: result.error });
          refresh();
          return;
        }
        setState({ status: "syncing", checked: i + batch.length, total });
      }

      const ended = await endSync(syncId);
      setState(ended.ok ? { status: "done", total } : { status: "failed", checked: total, total, error: ended.error });
      // The overview reads the stored check on the server, so it renders again with the new result.
      refresh();
    } catch (e) {
      // A server action can also fail on the network, e.g. when the connection drops.
      console.error("The sync stopped:", e);
      setState((current) => ({
        status: "failed",
        checked: current.status === "syncing" ? current.checked : 0,
        total: current.status === "syncing" ? current.total : 0,
        error: "The connection was lost. Start the sync again to continue.",
      }));
    } finally {
      isRunning.current = false;
    }
  }, [refresh]);

  // Closing or reloading the tab would stop the loop, so the browser asks first.
  const isSyncing = state.status === "syncing";
  useEffect(() => {
    if (!isSyncing) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [isSyncing]);

  return (
    <SyncContext value={{ state, isRefreshing, start: () => void start() }}>{children}</SyncContext>
  );
}

/** The current sync and how to start one. Must be used inside SyncProvider. */
export function useSync(): SyncContextValue {
  const value = useContext(SyncContext);
  if (!value) throw new Error("useSync must be used inside SyncProvider (src/app/layout.tsx).");
  return value;
}
