/**
 * The Settings page in grey blocks while it loads: the tab bar and the first tab's card (Instant connection).
 * Heights follow the line heights: labels and body text 24px, section heading 28px, Badge 32px.
 */

import { Card } from "@/components/ui/card";
import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";

const TAB_WIDTHS = ["w-36", "w-24", "w-40"];
const ROW_COUNT = 3;

export function SettingsSkeleton() {
  return (
    <SkeletonGroup label="Loading settings…" className="flex flex-col gap-6">
      {/* Same padding and line as the tabs in SettingsTabs. On phones the tabs are wider than the screen: the real bar
          scrolls, and here the overflow is cut off, so the page does not scroll sideways while it loads. */}
      <div className="flex gap-5 overflow-hidden border-b border-default md:gap-6 dark:border-white/15">
        {TAB_WIDTHS.map((width) => (
          <div key={width} className="shrink-0 border-b-2 border-transparent px-0.5 pb-3 pt-1">
            <Skeleton className={`h-6 ${width}`} />
          </div>
        ))}
      </div>

      {/* Same box as SettingsCard, with the rows of InstantConnectionCard. */}
      <Card className="flex w-full max-w-180 flex-col gap-3 p-5 shadow-sm">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <Skeleton className="h-7 w-44" />
            <Skeleton className="h-6 w-80 max-w-full" />
          </div>
          <Skeleton className="h-8 w-24 shrink-0" />
        </div>
        <div>
          {Array.from({ length: ROW_COUNT }, (_, i) => (
            <div
              key={i}
              className="flex items-center justify-between gap-3 border-b border-default py-2.5 dark:border-white/15"
            >
              <Skeleton className="h-6 w-24" />
              <Skeleton className="h-6 w-32" />
            </div>
          ))}
        </div>
        <div className="pt-1">
          <Skeleton className="h-6 w-72 max-w-full" />
        </div>
      </Card>
    </SkeletonGroup>
  );
}
