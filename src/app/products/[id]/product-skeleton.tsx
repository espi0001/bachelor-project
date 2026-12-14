/**
 * The product page in grey blocks while the product loads: breadcrumb, title, main image, extra images and requirements
 * panel.
 */

import { Card } from "@/components/ui/card";
import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";

// The real count is unknown until the product loads. Three fills one row from sm up, so a product with up to three
// extra images does not change height there.
const EXTRA_IMAGE_COUNT = 3;
// The rows per group for a product with one image: Main image, Product, Accessibility.
const REQUIREMENT_GROUP_ROWS = [3, 1, 1];

export function ProductSkeleton() {
  return (
    <SkeletonGroup label="Loading product…">
      {/* Heights follow the line heights: breadcrumb text-sm 20px, title text-3xl 36px, Badge 32px. */}
      <Skeleton className="mb-6 h-5 w-48" />

      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <Skeleton className="h-9 w-64 max-w-full" />
          <Skeleton className="h-8 w-40" />
        </div>
        <div className="flex flex-wrap gap-3">
          <Skeleton className="h-11 w-36" />
          <Skeleton className="h-11 w-40" />
        </div>
      </div>

      {/* Same grid and borders as the page, so it does not jump when the product arrives. */}
      <div className="grid gap-6 xl:grid-cols-3 xl:items-start">
        <div className="rounded-xl border border-black/10 p-6 xl:col-span-2 dark:border-white/15">
          <Skeleton className="mb-6 h-7 w-40" />
          <div className="flex flex-col gap-8">
            {/* Main image on its own row, as on the page: the image, then its heading, caption and badge. */}
            <div className="@container">
              <div className="flex flex-col gap-4 @2xl:flex-row @2xl:items-start @2xl:gap-6">
                <Skeleton className="aspect-square w-full max-w-72 @2xl:w-64 @2xl:shrink-0" />
                <div className="flex flex-1 flex-col gap-3">
                  <div className="flex flex-col gap-1">
                    <Skeleton className="h-6 w-28" />
                    <Skeleton className="h-5 w-64 max-w-full" />
                  </div>
                  <Skeleton className="h-8 w-32" />
                </div>
              </div>
            </div>

            <div>
              <Skeleton className="mb-4 h-6 w-28" />
              <div className="grid grid-cols-2 gap-6 sm:grid-cols-3">
                {Array.from({ length: EXTRA_IMAGE_COUNT }, (_, i) => (
                  <div key={i} className="flex flex-col gap-2">
                    <Skeleton className="aspect-square w-full" />
                    <Skeleton className="h-5 w-3/4" />
                    <Skeleton className="h-8 w-16" />
                  </div>
                ))}
              </div>
            </div>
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
