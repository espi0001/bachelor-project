/** Grey placeholder blocks shown in the shape of a page while its data loads. */

import type { ReactNode } from "react";

/** One grey block. Give it a size with `className`. Hidden from screen readers; SkeletonGroup says what is loading. */
export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`rounded-md bg-subtle motion-safe:animate-pulse dark:bg-white/10 ${className}`} />
  );
}

type SkeletonGroupProps = {
  /** Read once by screen readers instead of the blocks, e.g. "Loading products…". */
  label: string;
  className?: string;
  children: ReactNode;
};

export function SkeletonGroup({ label, className = "", children }: SkeletonGroupProps) {
  return (
    <div role="status" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}
