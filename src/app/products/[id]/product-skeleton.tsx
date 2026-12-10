/** The product page in grey blocks while the product loads: breadcrumb, title, image grid and requirements panel. */

import { Card } from "@/components/ui/card";
import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";

const IMAGE_COUNT = 6;
// The rows per group for a product with one image: Main image, Product, Accessibility.
const REQUIREMENT_GROUP_ROWS = [3, 1, 1];

export function ProductSkeleton() {
  return (
    <SkeletonGroup label="Loading product…">
      <Skeleton className="mb-6 h-4 w-48" />

      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <Skeleton className="h-9 w-64 max-w-full" />
          <Skeleton className="h-5 w-40" />
        </div>
        <div className="flex flex-wrap gap-3">
          <Skeleton className="h-11 w-36" />
          <Skeleton className="h-11 w-40" />
        </div>
      </div>

      {/* Same grid and borders as the page, so it does not jump when the product arrives. */}
      <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
        <div className="rounded-xl border border-black/10 p-6 lg:col-span-2 dark:border-white/15">
          <Skeleton className="mb-6 h-6 w-40" />
          <div className="grid grid-cols-2 gap-6 sm:grid-cols-3">
            {Array.from({ length: IMAGE_COUNT }, (_, i) => (
              <div key={i} className="flex flex-col gap-2">
                <Skeleton className="aspect-square w-full" />
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-6 w-16" />
              </div>
            ))}
          </div>
        </div>

        <Card className="flex flex-col gap-4 p-5">
          <div className="flex items-baseline justify-between gap-4">
            <div className="flex flex-col gap-0.5">
              <Skeleton className="h-7 w-36" />
              <Skeleton className="h-5 w-28" />
            </div>
            <Skeleton className="h-6 w-16" />
          </div>
          {REQUIREMENT_GROUP_ROWS.map((rowCount, i) => (
            <div key={i} className="flex flex-col gap-2">
              <Skeleton className="h-6 w-24" />
              {Array.from({ length: rowCount }, (_, j) => (
                <Skeleton key={j} className="h-5 w-full" />
              ))}
            </div>
          ))}
        </Card>
      </div>
    </SkeletonGroup>
  );
}
