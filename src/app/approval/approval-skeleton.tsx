/** The approval page in grey blocks while the images load: the search, the selection bar and a product group with image cards. */

import { Card } from "@/components/ui/card";
import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";

const CARD_COUNT = 2;
const ACTION_COUNT = 3;

export function ApprovalSkeleton() {
  return (
    <SkeletonGroup label="Loading images…" className="flex flex-col gap-8">
      {/* Search, then the selection bar with Select all and the two bulk buttons, as in ApprovalGroups. */}
      <Skeleton className="h-11 w-full sm:w-80" />
      <div className="-my-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
        <Skeleton className="h-5 w-24" />
        <div className="flex gap-3">
          <Skeleton className="h-11 w-28 sm:w-44" />
          <Skeleton className="h-11 w-28 sm:w-48" />
        </div>
      </div>

      <div className="flex flex-col gap-4">
        <Skeleton className="h-7 w-56 max-w-full" />
        {/* Same layout as ApprovalCard: it follows the card's own width (container query), not the screen's. */}
        {Array.from({ length: CARD_COUNT }, (_, i) => (
          <div key={i} className="@container">
            <Card as="div" className="flex flex-col gap-4 p-5 @3xl:flex-row @3xl:items-center">
              {/* ApprovalGroups always gives each card a selection checkbox. */}
              <Skeleton className="size-5 shrink-0" />
              <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 @3xl:flex">
                <Skeleton className="aspect-square w-full @3xl:w-37.5" />
                <span aria-hidden="true" className="typography-heading-page text-muted">
                  →
                </span>
                <Skeleton className="aspect-square w-full @3xl:w-37.5" />
              </div>
              <div className="flex flex-1 flex-col gap-2">
                <Skeleton className="h-7 w-32" />
                <Skeleton className="h-5 w-48 max-w-full" />
                <Skeleton className="h-8 w-20" />
              </div>
              {/* A draft has Approve, Generate again and Reject. */}
              <div className="flex flex-col gap-2 @3xl:w-40">
                {Array.from({ length: ACTION_COUNT }, (_, j) => (
                  <Skeleton key={j} className="h-11 w-full" />
                ))}
              </div>
            </Card>
          </div>
        ))}
      </div>
    </SkeletonGroup>
  );
}
