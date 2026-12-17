'use client';
/**
 * Dialog, opened from the "Improve images" menu, that gets an AI alt text from Instant for each image missing one. Each
 * is saved as a draft and shown as an approval card; drafts not handled here wait on the approval page.
 */

import { useRouter } from "next/navigation";
import { useId, useImperativeHandle, useRef, useState, type Ref } from "react";
import { suggestAltText } from "@/app/products/[id]/actions";
import { AltTextApprovalCard } from "@/components/alt-text-approval-card";
import type { ApprovalChange } from "@/components/approval-card";
import { DIALOG_CLASS_NAME, type DialogHandle } from "@/components/generate-form/dialog-parts";
import { DialogStep } from "@/components/generate-form/dialog-step";
import { imageRoleLabel } from "@/components/image-role-label";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { Icon } from "@/components/ui/icon";
import { approvalHref } from "@/lib/approval-url";
import type { ProductImage } from "@/lib/product";
import { useCloseDialogWhenHidden } from "@/components/use-close-dialog-when-hidden";

/** Where one image's suggestion is. Once it is a draft, its card keeps its own state. */
type RowState =
  | { status: "loading" }
  | { status: "error"; error: string }
  | { status: "ready"; draftId: string; text: string; revision: string };

/** An image missing alt text, with its place among all the product's images, which names it in the dialog. */
type MissingImage = { image: ProductImage; label: string };

export function AltTextDialog({
  productId,
  productTitle,
  images,
  ref,
}: {
  productId: string;
  productTitle: string;
  /** All the product's images, main image first. The dialog works on the ones missing alt text. */
  images: ProductImage[];
  /** How the "Improve images" menu opens the dialog. */
  ref: Ref<DialogHandle>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useCloseDialogWhenHidden(dialogRef);
  const router = useRouter();
  const baseId = useId();
  // The images shown. Only grows while the page is open, so a refresh behind the dialog does not move or drop cards.
  const [queue, setQueue] = useState<MissingImage[]>([]);
  const [rows, setRows] = useState<Record<string, RowState>>({});
  // What each card did, by media id, for the footer's count.
  const [changes, setChanges] = useState<Record<string, ApprovalChange>>({});

  const missing = images.flatMap((image, i) =>
    image.altText?.trim() ? [] : [{ image, label: imageRoleLabel(i, images.length) }],
  );
  const approvedCount = Object.values(changes).filter((change) => change === "uploaded").length;
  const rowList = Object.values(rows);

  function setRow(mediaId: string, row: RowState) {
    setRows((current) => ({ ...current, [mediaId]: row }));
  }

  // Each new draft and each card action changes the approval banner or the missing alt texts behind the dialog. While
  // it is open, onClose refreshes them; work that finishes after it closed refreshes them itself.
  function refreshIfClosed() {
    if (!dialogRef.current?.open) router.refresh();
  }

  async function suggest(mediaId: string) {
    setRow(mediaId, { status: "loading" });
    try {
      const result = await suggestAltText(productId, mediaId);
      setRow(
        mediaId,
        result.ok
          ? { status: "ready", draftId: result.draft.id, text: result.draft.text, revision: result.draft.revision }
          : { status: "error", error: result.error },
      );
      if (result.ok) refreshIfClosed();
    } catch {
      setRow(mediaId, { status: "error", error: "Could not reach the server. Try again." });
    }
  }

  function open() {
    // Cards already in the dialog stay as they are, also while their action runs. Only images that are new, or whose
    // suggestion failed, are asked for. An image with a draft gets it back without asking Instant again.
    const shown = new Set(queue.map(({ image }) => image.id));
    // Cards already shown get the image as the page has it now: a refresh brings fresh links (Instant's expire after
    // 30 minutes) and the image's current place. Cards are keyed by id, so they keep their state.
    const current = new Map(images.map((image, i) => [image.id, { image, label: imageRoleLabel(i, images.length) }]));
    const next = [
      ...queue.map((entry) => current.get(entry.image.id) ?? entry),
      ...missing.filter(({ image }) => !shown.has(image.id)),
    ];
    const toAsk = next.filter(({ image }) => {
      const row = rows[image.id];
      return !row || row.status === "error";
    });
    setQueue(next);
    dialogRef.current?.showModal();
    // All at once: the user opened the dialog to fix every image, and each suggestion takes a few seconds.
    for (const { image } of toAsk) void suggest(image.id);
  }

  useImperativeHandle(ref, () => ({ open }));

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${baseId}-title`}
      // Each suggestion is a draft, so the approval banner and the requirements panel behind the dialog count again.
      onClose={() => {
        if (rowList.some((row) => row.status === "ready") || Object.keys(changes).length > 0) router.refresh();
      }}
      className={DIALOG_CLASS_NAME}
    >
      <div className="mb-3 flex shrink-0 items-start justify-between gap-4 sm:mb-4">
        <h2 id={`${baseId}-title`} className="typography-heading-section sm:typography-heading-page">
          Alt text for {productTitle}
        </h2>
        <Button variant="tertiary" leadingIcon="close" onClick={() => dialogRef.current?.close()}>
          Close
        </Button>
      </div>

      <DialogStep
        top={
          <p className="typography-body-sm text-secondary dark:text-zinc-400">
            Instant&apos;s AI suggests an alt text for each image that has none. Edit it if needed, then approve it.
          </p>
        }
        bottom={
          <p className="flex items-start gap-3 rounded-lg bg-subtle p-4 typography-body-sm text-secondary dark:bg-white/5 dark:text-zinc-400">
            <Icon name="info" size="sm" className="mt-0.5" />
            Approved alt texts are saved in Instant. Review them in Instant to publish them to your shop. Suggestions you
            don&apos;t handle here wait on the approval page.
          </p>
        }
        footer={
          <div className="flex flex-wrap items-center justify-end gap-4">
            <p aria-live="polite" className="mr-auto typography-body-sm text-secondary dark:text-zinc-400">
              {approvedCount} of {queue.length} approved
            </p>
            <ButtonLink href={approvalHref(productId)} variant="secondary">
              Open approval page
            </ButtonLink>
            <Button onClick={() => dialogRef.current?.close()}>Done</Button>
          </div>
        }
        // Loading rows have nothing to focus, so a list of only those needs its own tab stop.
        scrollLabel={rowList.every((row) => row.status === "loading") ? "Images" : undefined}
      >
        <ul className="flex flex-col gap-3">
          {queue.map(({ image, label }) => {
            const row = rows[image.id] ?? { status: "loading" };
            return (
              <li key={image.id}>
                {row.status === "ready" ? (
                  <AltTextApprovalCard
                    // A new draft (e.g. after an error) is a new card, so it does not keep the old card's state.
                    key={row.draftId}
                    suggestionId={row.draftId}
                    text={row.text}
                    revision={row.revision}
                    imageUrl={image.url}
                    imageLabel={label}
                    productTitle={productTitle}
                    showProductTitle={false}
                    headingLevel="h3"
                    onChange={(change) => {
                      setChanges((current) => ({ ...current, [image.id]: change }));
                      refreshIfClosed();
                    }}
                  />
                ) : (
                  <PendingRow label={label} row={row} onRetry={() => suggest(image.id)} />
                )}
              </li>
            );
          })}
        </ul>
      </DialogStep>
    </dialog>
  );
}

/** An image whose suggestion is on its way, or failed. */
function PendingRow({
  label,
  row,
  onRetry,
}: {
  label: string;
  row: Exclude<RowState, { status: "ready" }>;
  onRetry: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-default p-4 dark:border-white/15">
      <h3 className="typography-label text-primary dark:text-zinc-100">Alt text · {label}</h3>
      {row.status === "loading" ? (
        <p role="status" className="typography-body-sm text-secondary dark:text-zinc-400">
          Getting a suggestion from Instant …
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="typography-body-sm text-error dark:text-red-400">
            {row.error}
          </p>
          <Button variant="secondary" onClick={onRetry}>
            Try again
          </Button>
        </div>
      )}
    </div>
  );
}
