'use client';
/**
 * A message in the bottom-right corner, on every page, that lists the images being generated or upscaled and those
 * uploaded to Instant since it was last closed. It stays until the user closes it and can be collapsed to its title.
 */

import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useIsModalOpen } from "@/components/use-is-modal-open";
import { useActivity, type ActivityItem, type ActivityKind, type ActivityStatus } from "./activity-provider";

const STATUS_LABELS: Record<ActivityStatus, Record<ActivityKind, string>> = {
  running: { uploaded: "Uploading…", generated: "Generating…", upscaled: "Upscaling…" },
  done: { uploaded: "Uploaded to Instant", generated: "Generated", upscaled: "Upscaled" },
  failed: { uploaded: "Upload failed", generated: "Could not generate", upscaled: "Could not upscale" },
};

const RUNNING_VERBS: Record<ActivityKind, string> = {
  uploaded: "Uploading",
  generated: "Generating",
  upscaled: "Upscaling",
};

function imagesLabel(count: number): string {
  return `${count} image${count === 1 ? "" : "s"}`;
}

/** E.g. "Generating 2 images", then "2 images generated". With more than one kind, the rows say which is which. */
function titleOf(items: ActivityItem[]): string {
  const running = items.filter((item) => item.status === "running");
  if (running.length > 0) {
    const kinds = new Set(running.map((item) => item.kind));
    const [kind] = kinds;
    const verb = kinds.size === 1 ? RUNNING_VERBS[kind] : "Working on";
    return `${verb} ${imagesLabel(running.length)}`;
  }
  const done = items.filter((item) => item.status === "done");
  const failedCount = items.length - done.length;
  const kinds = new Set(done.map((item) => item.kind));
  const [kind] = kinds;
  const doneTitle = kinds.size === 1 ? `${imagesLabel(done.length)} ${kind}` : `${imagesLabel(done.length)} done`;
  if (failedCount === 0) return doneTitle;
  return done.length === 0 ? `${imagesLabel(failedCount)} failed` : `${doneTitle}, ${failedCount} failed`;
}

export function ActivityToast() {
  const { items, clear } = useActivity();
  // Kept here, so it survives the card waiting for a modal to close.
  const [isCollapsed, setIsCollapsed] = useState(false);
  const hasItems = items.length > 0;
  // Only checks while there is something to show, since this component is always mounted in the layout.
  const isModalOpen = useIsModalOpen(hasItems);
  const isVisible = hasItems && !isModalOpen;

  function close() {
    clear();
    // The next message opens expanded, so its first image is seen.
    setIsCollapsed(false);
  }

  return (
    <>
      {/* Always there, so a screen reader announces it when it changes. Only the title: a status region reads all of
          its content again on every change, which would repeat the whole list each time one image finishes. */}
      <p role="status" className="sr-only">
        {isVisible ? titleOf(items) : ""}
      </p>
      {isVisible && (
        <ActivityCard
          items={items}
          isCollapsed={isCollapsed}
          onToggle={() => setIsCollapsed((current) => !current)}
          onClose={close}
        />
      )}
    </>
  );
}

function ActivityCard({
  items,
  isCollapsed,
  onToggle,
  onClose,
}: {
  items: ActivityItem[];
  isCollapsed: boolean;
  onToggle: () => void;
  onClose: () => void;
}) {
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const listId = `${baseId}-list`;

  return (
    <div className="w-[calc(100vw-2rem)] overflow-hidden rounded-lg border border-default bg-surface shadow-modal sm:w-96 dark:border-white/15 dark:bg-zinc-900">
      <div className="flex items-center gap-1 bg-subtle py-2 pr-2 pl-4 dark:bg-zinc-800">
        <p id={titleId} className="flex-1 typography-body-sm font-semibold text-primary dark:text-zinc-100">
          {titleOf(items)}
        </p>
        <Button
          variant="tertiary"
          icon="chevron-down"
          aria-label={isCollapsed ? "Show images" : "Hide images"}
          aria-expanded={!isCollapsed}
          aria-controls={listId}
          onClick={onToggle}
          // The chevron points up when the list is hidden, as in the file upload messages people know.
          className={`p-1 ${isCollapsed ? "rotate-180" : ""}`}
        />
        <Button variant="tertiary" icon="close" aria-label="Close message" onClick={onClose} className="p-1" />
      </div>
      {/* tabIndex lets keyboard users scroll a long list. */}
      <ul
        id={listId}
        hidden={isCollapsed}
        tabIndex={0}
        aria-labelledby={titleId}
        className="max-h-64 overflow-y-auto py-1 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-instant-blue"
      >
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-3 px-4 py-2">
            <Icon name="images" size="sm" className="text-secondary dark:text-zinc-400" />
            <div className="min-w-0 flex-1">
              <p className="truncate typography-body-sm text-primary dark:text-zinc-100">
                {item.typeLabel} · {item.productTitle ?? "Deleted product"}
              </p>
              <p
                className={`typography-caption-sm ${item.status === "failed" ? "text-error dark:text-red-400" : "text-secondary dark:text-zinc-400"}`}
              >
                {STATUS_LABELS[item.status][item.kind]}
              </p>
            </div>
            <StatusMark status={item.status} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Decorative: the text above already says the status. */
function StatusMark({ status }: { status: ActivityStatus }) {
  if (status === "running") {
    return (
      <span
        aria-hidden="true"
        className="size-4.5 shrink-0 animate-spin rounded-full border-2 border-default border-t-instant-blue motion-reduce:animate-none"
      />
    );
  }
  if (status === "failed") {
    return (
      <span
        aria-hidden="true"
        className="inline-flex size-4.5 shrink-0 items-center justify-center rounded-full bg-error text-[11px] font-semibold text-error"
      >
        !
      </span>
    );
  }
  return <Icon name="check-circle-filled" size="sm" className="text-success" />;
}
