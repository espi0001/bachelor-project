/**
 * The overview in grey blocks while the products load: sync bar, the four stat cards, search and filters, and a few
 * product rows. Laid out like the real page, so it does not jump when the data arrives.
 */

import { Card } from "@/components/ui/card";
import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";

const STAT_CARD_COUNT = 4;
const FILTER_COUNT = 3;
const COLUMN_COUNT = 4;
const PRODUCT_ROW_COUNT = 6;

export function OverviewSkeleton() {
  return (
    <SkeletonGroup label="Loading products…" className="flex flex-col gap-6">
      {/* SyncBar. Heights follow the text styles' line heights (body 24px, page heading 36px) and 44px controls. */}
      <Card className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-col gap-1">
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-6 w-72 max-w-full" />
        </div>
        <Skeleton className="h-11 w-36" />
      </Card>

      {/* StatCard */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: STAT_CARD_COUNT }, (_, i) => (
          <Card key={i} className="flex flex-col gap-1 p-4">
            <Skeleton className="h-6 w-32" />
            <Skeleton className="h-9 w-16" />
          </Card>
        ))}
      </div>

      {/* Search and filters sit above the list, as in SearchableProductTable: search first on phones,
          filters at the left and search at the right from xl up. */}
      <div className="flex flex-col gap-3 xl:flex-row-reverse xl:justify-between">
        <Skeleton className="h-11 w-full shrink-0 sm:w-80" />
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          {Array.from({ length: FILTER_COUNT }, (_, i) => (
            <Skeleton key={i} className="h-11 w-full sm:w-36" />
          ))}
        </div>
      </div>

      {/* ProductList: cards on phones, a bordered table of rows from the `rows` breakpoint up. */}
      <div className="rows:rounded-lg rows:border rows:border-default rows:bg-surface rows:pt-4 rows:dark:border-white/15 rows:dark:bg-zinc-950">
        <div className="pb-3 rows:px-4 xl:px-5">
          <Skeleton className="h-7 w-32" />
        </div>
        <div className="flex gap-4 pb-2 rows:border-t rows:border-default rows:bg-subtle rows:px-4 rows:py-2.5 xl:px-5 rows:dark:border-white/15 rows:dark:bg-zinc-900">
          {Array.from({ length: COLUMN_COUNT }, (_, i) => (
            <Skeleton key={i} className="h-5 w-16" />
          ))}
        </div>
        <div className="flex flex-col gap-2 rows:gap-0">
          {Array.from({ length: PRODUCT_ROW_COUNT }, (_, i) => (
            <div
              key={i}
              className="flex items-start gap-3 border-default bg-surface max-rows:rounded-lg max-rows:border max-rows:p-3 rows:border-t rows:px-4 rows:py-3 xl:px-5 dark:border-white/15 dark:bg-zinc-950"
            >
              <Skeleton className="size-25 shrink-0" />
              <div className="flex min-w-0 flex-1 flex-col gap-2">
                <Skeleton className="h-6 w-48 max-w-full" />
                <Skeleton className="h-6 w-32" />
              </div>
              <Skeleton className="hidden h-6 w-24 rows:block" />
              <Skeleton className="hidden h-11 w-20 lg:block" />
            </div>
          ))}
        </div>
      </div>
    </SkeletonGroup>
  );
}
