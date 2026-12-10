'use client';
/**
 * Tracks the images being generated or upscaled, and those uploaded to Instant, for the message in the corner. It sits
 * in the root layout, so the list survives moving between pages and closing the dialog that started the work.
 */

import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";

export const ACTIVITY_KINDS = ["uploaded", "generated", "upscaled"] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export type ActivityStatus = "running" | "done" | "failed";

/** What the work is about, as the caller knows it. */
export type ActivitySubject = {
  kind: ActivityKind;
  /** E.g. "Packshot" or "Upscale: Main image". */
  typeLabel: string;
  /** Null if the product no longer exists. */
  productTitle: string | null;
};

export type ActivityItem = ActivitySubject & { id: number; status: ActivityStatus };

type ActivityContextValue = {
  /** Oldest first. */
  items: ActivityItem[];
  /** Adds a row that is still working. Call the returned function with the result when it is done. */
  start: (subject: ActivitySubject) => (isOk: boolean) => void;
  /** Removes every row. Work still running adds its row again when it ends, so its result is not lost. */
  clear: () => void;
};

const ActivityContext = createContext<ActivityContextValue | null>(null);

export function ActivityProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ActivityItem[]>([]);
  const nextId = useRef(0);

  const add = useCallback((subject: ActivitySubject, status: ActivityStatus) => {
    const id = nextId.current++;
    setItems((current) => [...current, { ...subject, id, status }]);
    return id;
  }, []);

  const start = useCallback(
    (subject: ActivitySubject) => {
      const id = add(subject, "running");
      return (isOk: boolean) => {
        const status: ActivityStatus = isOk ? "done" : "failed";
        setItems((current) =>
          current.some((item) => item.id === id)
            ? current.map((item) => (item.id === id ? { ...item, status } : item))
            : [...current, { ...subject, id, status }],
        );
      };
    },
    [add],
  );
  const clear = useCallback(() => setItems([]), []);
  const value = useMemo(() => ({ items, start, clear }), [items, start, clear]);

  return <ActivityContext value={value}>{children}</ActivityContext>;
}

/**
 * One row at a time for a button that runs work, e.g. Approve on a card. `end` may be called more than once: only the
 * first call after `begin` counts, so a caller can end the row on its result and again in `finally` for a thrown error.
 */
export function useActivityRow() {
  const { start } = useActivity();
  const finish = useRef<((isOk: boolean) => void) | null>(null);
  return {
    begin: (subject: ActivitySubject) => {
      finish.current = start(subject);
    },
    end: (isOk: boolean) => {
      finish.current?.(isOk);
      finish.current = null;
    },
  };
}

/** The tracked images and how to add one. Must be used inside ActivityProvider. */
export function useActivity(): ActivityContextValue {
  const value = useContext(ActivityContext);
  if (!value) throw new Error("useActivity must be used inside ActivityProvider (src/app/layout.tsx).");
  return value;
}
