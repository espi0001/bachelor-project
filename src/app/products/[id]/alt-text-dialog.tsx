'use client';
/**
 * Dialog, opened from the "Improve images" menu, with an AI suggestion from Instant for each image missing alt text.
 * The user edits and approves each one, which saves it in Instant and puts it in Instant's Review.
 */

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useId, useImperativeHandle, useRef, useState, type Ref } from "react";
import { approveAltText, suggestAltText } from "@/app/products/[id]/actions";
import { DIALOG_CLASS_NAME, type DialogHandle } from "@/components/generate-form/dialog-parts";
import { DialogStep } from "@/components/generate-form/dialog-step";
import { imageRoleLabel } from "@/components/image-role-label";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import type { ProductImage } from "@/lib/product";

/** Instant's hard limit on the alt field. approveAltText checks it again on the server. */
const ALT_TEXT_MAX_LENGTH = 512;

/** Where one image's suggestion is. `locale` is the one the shown text is in; Approve saves in that locale only. */
type RowState =
  | { status: "loading" }
  | { status: "error"; error: string }
  | { status: "ready"; text: string; locale: string; error?: string }
  | { status: "saving"; text: string; locale: string }
  | { status: "saved"; text: string }
  | { status: "skipped" };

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
  const router = useRouter();
  const baseId = useId();
  // The images missing alt text when the dialog was opened. Fixed, so a refresh behind the dialog does not move rows.
  const [queue, setQueue] = useState<MissingImage[]>([]);
  const [rows, setRows] = useState<Record<string, RowState>>({});
  // Bumped on every open, so a suggestion that arrives after the dialog was reopened is dropped.
  const runRef = useRef(0);

  const missing = images.flatMap((image, i) =>
    image.altText?.trim() ? [] : [{ image, label: imageRoleLabel(i, images.length) }],
  );
  const savedCount = Object.values(rows).filter((row) => row.status === "saved").length;

  function setRow(mediaId: string, row: RowState) {
    setRows((current) => ({ ...current, [mediaId]: row }));
  }

  async function suggest(mediaId: string, run: number) {
    setRow(mediaId, { status: "loading" });
    let next: RowState;
    try {
      const result = await suggestAltText(productId, mediaId);
      // Instant suggests per locale. Only the first is shown, and Approve saves it in its own locale only, so a text the
      // user never saw is not written into another language. The catalogs we know write one language.
      next = result.ok
        ? { status: "ready", text: result.suggestions[0].text, locale: result.suggestions[0].locale }
        : { status: "error", error: result.error };
    } catch {
      next = { status: "error", error: "Could not reach the server. Try again." };
    }
    if (runRef.current === run) setRow(mediaId, next);
  }

  function open() {
    // Closing does not stop the requests. While one is still running, reopening shows that run as it is: starting a new
    // run would ask Instant again for suggestions already on their way, and a pending approval would land on a row the
    // new run reset (marking it saved, then the new suggestion turning it back to unsaved).
    if (Object.values(rows).some((row) => row.status === "loading" || row.status === "saving")) {
      dialogRef.current?.showModal();
      return;
    }
    const run = ++runRef.current;
    setQueue(missing);
    setRows(Object.fromEntries(missing.map(({ image }) => [image.id, { status: "loading" } as const])));
    dialogRef.current?.showModal();
    // All at once: the user opened the dialog to fix every image, and each suggestion takes a few seconds.
    for (const { image } of missing) void suggest(image.id, run);
  }

  useImperativeHandle(ref, () => ({ open }));

  async function approve(mediaId: string) {
    const row = rows[mediaId];
    if (row?.status !== "ready") return;
    setRow(mediaId, { status: "saving", text: row.text, locale: row.locale });
    try {
      const result = await approveAltText(productId, mediaId, row.text, row.locale);
      setRow(mediaId, result.ok ? { status: "saved", text: row.text } : { ...row, error: result.error });
      // Approved after the dialog was closed: onClose refreshed too early for it.
      if (result.ok && !dialogRef.current?.open) router.refresh();
    } catch {
      setRow(mediaId, { ...row, error: "Could not reach the server. Try again." });
    }
  }

  return (
    <>
      <dialog
        ref={dialogRef}
        aria-labelledby={`${baseId}-title`}
        // The requirements panel behind the dialog counts the missing alt texts again.
        onClose={() => {
          if (savedCount > 0) router.refresh();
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
            <p className="typography-body-sm text-secondary">
              Instant&apos;s AI suggests an alt text for each image that has none. Edit it if needed, then approve it.
            </p>
          }
          bottom={
            <p className="flex items-start gap-3 rounded-lg bg-subtle p-4 typography-body-sm text-secondary">
              <Icon name="info" size="sm" className="mt-0.5" />
              Approved alt texts are saved in Instant. Review them in Instant to publish them to your shop.
            </p>
          }
          footer={
            <div className="flex flex-wrap items-center justify-end gap-4">
              <p aria-live="polite" className="mr-auto typography-body-sm text-secondary">
                {savedCount} of {queue.length} saved
              </p>
              <Button onClick={() => dialogRef.current?.close()}>Done</Button>
            </div>
          }
          // Rows that are loading, saved or skipped have nothing to focus, so a list of only those needs its own tab stop.
          scrollLabel={
            Object.values(rows).every(
              (row) => row.status === "loading" || row.status === "saved" || row.status === "skipped",
            )
              ? "Images"
              : undefined
          }
        >
          <ul className="flex flex-col gap-3">
            {queue.map(({ image, label }) => (
              <AltTextRow
                key={image.id}
                image={image}
                label={label}
                row={rows[image.id] ?? { status: "loading" }}
                onTextChange={(text) => {
                  const row = rows[image.id];
                  if (row?.status === "ready") setRow(image.id, { ...row, text, error: undefined });
                }}
                onApprove={() => approve(image.id)}
                onSkip={() => setRow(image.id, { status: "skipped" })}
                onRetry={() => suggest(image.id, runRef.current)}
              />
            ))}
          </ul>
        </DialogStep>
      </dialog>
    </>
  );
}

/** One image in the dialog: its thumbnail and name, and its suggestion to edit and approve, or where it is. */
function AltTextRow({
  image,
  label,
  row,
  onTextChange,
  onApprove,
  onSkip,
  onRetry,
}: {
  image: ProductImage;
  label: string;
  row: RowState;
  onTextChange: (text: string) => void;
  onApprove: () => void;
  onSkip: () => void;
  onRetry: () => void;
}) {
  const fieldId = useId();
  const errorId = useId();
  const isEditable = row.status === "ready" || row.status === "saving";
  const text = isEditable ? row.text : "";
  const rowError = row.status === "ready" ? row.error : undefined;

  return (
    <li className="flex flex-col gap-3 rounded-lg border border-default p-3 sm:flex-row sm:gap-4">
      {/* Empty alt: the label next to it names the image, and the image has no alt text to show yet. */}
      <Image
        src={image.url}
        alt=""
        width={96}
        height={96}
        className="size-24 shrink-0 rounded-md bg-subtle object-contain"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        {/* A label only while there is a field to name; otherwise a plain name. */}
        {isEditable ? (
          <label htmlFor={fieldId} className="typography-label text-primary">
            {label}
          </label>
        ) : (
          <p className="typography-label text-primary">{label}</p>
        )}

        {row.status === "loading" && (
          <p role="status" className="typography-body-sm text-secondary">
            Getting a suggestion from Instant …
          </p>
        )}

        {row.status === "error" && (
          <div className="flex flex-wrap items-center gap-3">
            <p role="alert" className="typography-body-sm text-error dark:text-red-400">
              {row.error}
            </p>
            <Button variant="secondary" onClick={onRetry}>
              Try again
            </Button>
          </div>
        )}

        {isEditable && (
          <>
            <textarea
              id={fieldId}
              value={text}
              onChange={(event) => onTextChange(event.target.value)}
              readOnly={row.status === "saving"}
              maxLength={ALT_TEXT_MAX_LENGTH}
              rows={2}
              aria-describedby={rowError ? errorId : undefined}
              className="w-full resize-y rounded-lg border border-default bg-surface px-3 py-2 typography-body-sm text-primary focus-ring"
            />
            {rowError && (
              <p id={errorId} role="alert" className="typography-body-sm text-error dark:text-red-400">
                {rowError}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-end gap-3">
              <span className="mr-auto typography-body-sm text-secondary dark:text-zinc-400">
                {text.length} / {ALT_TEXT_MAX_LENGTH}
              </span>
              <Button variant="secondary" onClick={onSkip} disabled={row.status === "saving"}>
                Skip
              </Button>
              <Button onClick={onApprove} disabled={row.status === "saving"}>
                {row.status === "saving" ? "Saving …" : "Approve"}
              </Button>
            </div>
          </>
        )}

        {/* The same badge and words as an approved image on the approval card. The app only knows the text is in
            Instant; the merchant sends it to the shop with a Release in Instant's Review. */}
        {row.status === "saved" && (
          <div role="status" className="flex flex-col items-start gap-2">
            <p className="typography-body-sm text-primary">{row.text}</p>
            <Badge variant="success">Uploaded</Badge>
            <p className="typography-body-sm text-secondary dark:text-zinc-400">Waiting for a Release in Instant.</p>
          </div>
        )}

        {row.status === "skipped" && <p className="typography-body-sm text-secondary">Skipped</p>}
      </div>
    </li>
  );
}
