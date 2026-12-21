'use client';
/**
 * "Upscale image" button (or the "Improve images" menu) that opens a dialog in three steps: choose which of the product's images to upscale,
 * upscale them, then approve or reject each one.
 */

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useImperativeHandle, useRef, useState, type Ref } from "react";
import { generateImage, type GenerateImageResult } from "@/app/products/[id]/actions";
import { useActivity } from "@/components/activity/activity-provider";
import { ApprovalCard, type ApprovalChange } from "@/components/approval-card";
import {
  DIALOG_CLASS_NAME,
  estimateTimeLeft,
  isSaved,
  GenerateStatus,
  StepList,
  type DialogHandle,
  type DialogStatus,
} from "@/components/generate-form/dialog-parts";
import { DialogStep } from "@/components/generate-form/dialog-step";
import { imageRoleLabel } from "@/components/image-role-label";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Icon } from "@/components/ui/icon";
import { IMAGE_TYPE_LABELS } from "@/lib/image-types";
import type { ProductImage } from "@/lib/product";
import { UPSCALE_BLOCK_LABELS, UPSCALE_TARGET_SIDE, upscalePlan, type UpscalePlan } from "@/lib/upscale";
import { useCloseDialogWhenHidden } from "@/components/use-close-dialog-when-hidden";

/** A result, with the product image it was upscaled from. */
type Result = GenerateImageResult & { sourceId: string };

/** The images that can be upscaled. They start selected: the dialog is there to fix images that are too small. */
function upscalableIds(images: ProductImage[]): string[] {
  return images.filter((image) => upscalePlan(image.width, image.height).ok).map((image) => image.id);
}

function positionLabel(images: ProductImage[], imageId: string): string {
  const index = images.findIndex((image) => image.id === imageId);
  // The source can disappear if the product is refreshed while the dialog is open.
  if (index === -1) return "Removed image";
  return imageRoleLabel(index, images.length);
}

/** E.g. "Upscale: Main image". */
function upscaleLabel(images: ProductImage[], sourceId: string): string {
  return `${IMAGE_TYPE_LABELS.upscale}: ${positionLabel(images, sourceId)}`;
}

export function UpscaleImagesDialog({
  productId,
  productTitle,
  images,
  disabledReason,
  hasButton = true,
  ref,
}: {
  productId: string;
  productTitle: string;
  /** The product's own images. Upscale only takes these, never a file from the device. */
  images: ProductImage[];
  /** When set, the button is disabled and this text explains why. */
  disabledReason?: string;
  /** False when something else opens the dialog through `ref`, e.g. the "Improve images" menu. */
  hasButton?: boolean;
  ref?: Ref<DialogHandle>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useCloseDialogWhenHidden(dialogRef);
  const router = useRouter();
  const baseId = useId();
  const footerNoteId = `${baseId}-footer-note`;
  const [selectedIds, setSelectedIds] = useState<string[]>(() => upscalableIds(images));
  const [status, setStatus] = useState<DialogStatus>("choosing");
  // The images being upscaled, fixed when Upscale is clicked. Results arrive in the same order.
  const [queue, setQueue] = useState<ProductImage[]>([]);
  const [results, setResults] = useState<Result[]>([]);
  // E.g. "approx. 2 min. left". Null until the first image is done, since there is nothing to estimate from.
  const [timeLeft, setTimeLeft] = useState<string | null>(null);
  // What happened to each upscaled image in the approve step, by image ID.
  const [changes, setChanges] = useState<Record<string, ApprovalChange>>({});
  const { start } = useActivity();

  const generating = status === "generating";
  // The page's data may be refreshed while the dialog is open, so only images that are still there and allowed count.
  const selected = images.filter(
    (image) => selectedIds.includes(image.id) && upscalePlan(image.width, image.height).ok,
  );
  const total = selected.length;
  const imagesLabel = `${total} image${total === 1 ? "" : "s"}`;
  const generatedCount = results.filter((r) => r.ok).length;
  // No images means nothing to upscale. Upscale never takes uploads, so the button is simply disabled.
  const isDisabled = Boolean(disabledReason) || images.length === 0;

  function open() {
    // Closing the dialog does not stop upscaling, so reopening it during a run shows that run's progress.
    // Otherwise start fresh, with every image that can be upscaled selected.
    if (!generating) {
      setStatus("choosing");
      setResults([]);
      setChanges({});
      setSelectedIds(upscalableIds(images));
    }
    dialogRef.current?.showModal();
  }

  useImperativeHandle(ref, () => ({ open }));

  function close() {
    // Allowed while upscaling: the loop in generate() keeps running as long as the page stays open.
    dialogRef.current?.close();
  }

  function toggle(imageId: string, checked: boolean) {
    setSelectedIds((current) => (checked ? [...current, imageId] : current.filter((id) => id !== imageId)));
  }

  async function generate() {
    const toUpscale = [...selected];
    setQueue(toUpscale);
    setStatus("generating");
    setResults([]);
    setChanges({});
    setTimeLeft(null);
    const startedAt = Date.now();
    // Every image gets its row in the corner message now, so the user sees the run on any page after closing the dialog.
    const finishers = toUpscale.map((image) =>
      start({ kind: "upscaled", typeLabel: upscaleLabel(images, image.id), productTitle }),
    );
    // Whether this run saved an image, which then waits on /approval and counts in the product page's approval banner.
    let hasNewImage = false;
    try {
      // One call per image, so the progress bar can count real progress.
      for (const [i, image] of toUpscale.entries()) {
        let result: GenerateImageResult;
        try {
          result = await generateImage(productId, "upscale", { kind: "product-image", imageId: image.id });
        } catch {
          // The call itself failed (e.g. lost connection or the app was redeployed). Record it and carry on.
          result = { ok: false, error: "Could not reach the server. Try again." };
        }
        setResults((current) => [...current, { ...result, sourceId: image.id }]);
        finishers[i](result.ok);
        if (isSaved(result)) hasNewImage = true;
        setTimeLeft(estimateTimeLeft(Date.now() - startedAt, i + 1, toUpscale.length));
      }
    } finally {
      // Always move on, so Close and Escape work again. Otherwise the user is stuck in the dialog.
      setStatus("approving");
      // Closed during the run: onClose refreshed too early to see the last images, so refresh now.
      if (hasNewImage && !dialogRef.current?.open) router.refresh();
    }
  }

  return (
    <>
      {hasButton && (
        <div className="flex items-center gap-3">
          {disabledReason && (
            <p id={`${baseId}-disabled-reason`} className="typography-body-sm text-secondary">
              {disabledReason}
            </p>
          )}
          <Button
            variant="secondary"
            onClick={open}
            disabled={isDisabled}
            aria-describedby={disabledReason ? `${baseId}-disabled-reason` : undefined}
          >
            Upscale image
          </Button>
        </div>
      )}

      <dialog
        ref={dialogRef}
        aria-labelledby={`${baseId}-title`}
        // After a run, the product page behind the dialog reloads its data: an uploaded image shows in its gallery, and
        // the approval banner counts drafts and rejections.
        onClose={() => {
          if (results.some(isSaved) || Object.keys(changes).length > 0) router.refresh();
        }}
        className={DIALOG_CLASS_NAME}
      >
        <div className="mb-3 flex shrink-0 items-start justify-between gap-4 sm:mb-4">
          <h2
            id={`${baseId}-title`}
            // Smaller on mobile, so a long product name does not take three lines.
            className="typography-heading-section sm:typography-heading-page"
          >
            Upscale images for {productTitle}
          </h2>
          <Button variant="tertiary" leadingIcon="close" onClick={close}>
            Close
          </Button>
        </div>

        <StepList current={status} kind="upscale" />

        {status === "choosing" && (
          <DialogStep
            top={
              <>
                <h3 id={`${baseId}-images-heading`} className="typography-label">
                  Product images
                </h3>
                <p className="typography-body-sm text-secondary">
                  Choose the product images to upscale. Each one is made larger with AI, so it meets the{" "}
                  {UPSCALE_TARGET_SIDE} × {UPSCALE_TARGET_SIDE} px requirement.
                </p>
              </>
            }
            bottom={
              <p className="flex items-start gap-3 rounded-lg bg-subtle p-4 typography-body-sm text-secondary">
                <Icon name="info" size="sm" className="mt-0.5" />
                Each upscaled image must be approved first. Then it replaces the original on the product.
              </p>
            }
            footer={
              <div className="flex flex-wrap items-center justify-end gap-3">
                {/* The count, or why Upscale is disabled. The button points to this text when it is disabled.
                    The count is hidden on mobile, because the Upscale button already says it. */}
                <p
                  id={footerNoteId}
                  className={`mr-auto typography-body-sm text-secondary ${total === 0 ? "" : "max-sm:hidden"}`}
                >
                  {total === 0 ? "Choose at least one image" : imagesLabel}
                </p>
                {/* Hidden on mobile: Close in the header does the same, and the footer then fits on one line. */}
                <Button variant="secondary" onClick={close} className="max-sm:hidden">
                  Cancel
                </Button>
                <Button
                  className="max-sm:w-full"
                  onClick={generate}
                  disabled={total === 0}
                  aria-describedby={total === 0 ? footerNoteId : undefined}
                >
                  Upscale {imagesLabel}
                </Button>
              </div>
            }
            scrollLabel={upscalableIds(images).length === 0 ? "Product images" : undefined}
          >
            {/* A group instead of a fieldset, because its heading sits in the fixed part above the scroll area. */}
            <div role="group" aria-labelledby={`${baseId}-images-heading`}>
              <ul className="flex flex-col gap-2">
                {images.map((image, i) => (
                  <UpscaleOption
                    key={image.id}
                    image={image}
                    position={i}
                    imageCount={images.length}
                    plan={upscalePlan(image.width, image.height)}
                    checked={selectedIds.includes(image.id)}
                    onCheckedChange={(checked) => toggle(image.id, checked)}
                  />
                ))}
              </ul>
            </div>
          </DialogStep>
        )}

        {generating && (
          <DialogStep
            top={
              <>
                <p className="mb-3 typography-label">
                  Upscaling {queue.length} image{queue.length === 1 ? "" : "s"} …
                </p>
                <div
                  role="progressbar"
                  aria-label="Upscaling images"
                  aria-valuemin={0}
                  aria-valuemax={queue.length}
                  aria-valuenow={results.length}
                  className="h-2 w-full overflow-hidden rounded-full bg-subtle"
                >
                  <div
                    className="h-full rounded-full bg-brand transition-[width]"
                    style={{ width: `${(results.length / queue.length) * 100}%` }}
                  />
                </div>
              </>
            }
            footer={
              <div className="flex flex-wrap items-center justify-end gap-4">
                {/* Announced as each image finishes; the per-row badges would be too chatty. */}
                <p aria-live="polite" className="mr-auto typography-body-sm text-secondary">
                  {results.length} of {queue.length} done{timeLeft && ` · ${timeLeft}`}
                </p>
                <Button variant="secondary" onClick={close}>
                  Close
                </Button>
              </div>
            }
            // The rows have nothing to focus, so the list itself must be focusable to scroll it with the keyboard.
            scrollLabel="Images being upscaled"
          >
            <ul className="flex flex-col gap-2">
              {queue.map((image, i) => (
                <li key={image.id} className="flex items-center gap-4 rounded-lg border border-default p-3">
                  {/* Empty alt: the text next to it says what the image is. */}
                  <Image
                    src={image.url}
                    alt=""
                    width={56}
                    height={56}
                    className="size-14 shrink-0 rounded-md bg-subtle object-contain"
                  />
                  <p className="min-w-0 flex-1 typography-label text-primary">{positionLabel(images, image.id)}</p>
                  <GenerateStatus result={results[i]} isCurrent={i === results.length} kind="upscale" />
                </li>
              ))}
            </ul>
          </DialogStep>
        )}

        {status === "approving" && (
          <DialogStep
            top={
              <>
                <h3 className="typography-label">
                  Review {generatedCount} image{generatedCount === 1 ? "" : "s"}
                </h3>
                <p className="typography-body-sm text-secondary">
                  Nothing is sent to the shop or feeds until you approve.
                </p>
              </>
            }
            footer={
              <div className="flex flex-wrap items-center justify-between gap-4">
                <p className="typography-body-sm text-secondary">
                  Images you don&apos;t approve or reject now wait on the{" "}
                  <Link href="/approval" className="rounded-sm focus-ring underline hover:text-primary">
                    Approval page
                  </Link>
                  .
                </p>
                <Button onClick={close}>Done</Button>
              </div>
            }
            // Make the results keyboard-scrollable when no card has an enabled button left. A rejected card still
            // has Undo, so only an uploaded card counts as done.
            scrollLabel={
              results.some((result) => result.ok && changes[result.imageId] !== "uploaded") ? undefined : "Results"
            }
          >
            <ul className="flex flex-col gap-4">
              {results.map((result) => {
                const typeLabel = upscaleLabel(images, result.sourceId);
                return (
                  <li key={result.ok ? result.imageId : result.sourceId}>
                    {result.ok ? (
                      <ApprovalCard
                        imageId={result.imageId}
                        // A new image is always a draft. The card tracks a failed upload itself from here on.
                        uploadFailed={false}
                        onChange={(next) => {
                          setChanges((current) => ({ ...current, [result.imageId]: next }));
                          // Finished after the dialog was closed (e.g. an upload): onClose refreshed too early for it.
                          if (!dialogRef.current?.open) router.refresh();
                        }}
                        typeLabel={typeLabel}
                        isUpscale
                        headingLevel="h3"
                        productTitle={productTitle}
                        originalUrl={result.sourceImageUrl}
                        generatedUrl={result.imageUrl}
                        storagePath={result.storagePath}
                        size={result.size}
                      />
                    ) : (
                      <div className="rounded-lg border border-default p-6">
                        <h3 className="mb-1 typography-heading-section">{typeLabel}</h3>
                        <p role="alert" className="typography-body-sm text-error">
                          {result.error}
                        </p>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </DialogStep>
        )}
      </dialog>
    </>
  );
}

/**
 * One product image in the choose step: a checkbox, the image, its size and what upscaling gives, and a label saying
 * whether upscaling is required, recommended or not possible.
 */
function UpscaleOption({
  image,
  position,
  imageCount,
  plan,
  checked,
  onCheckedChange,
}: {
  image: ProductImage;
  /** The image's index; 0 is the main image. */
  position: number;
  imageCount: number;
  plan: UpscalePlan;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const detailsId = useId();
  const isMain = position === 0;
  const label = imageRoleLabel(position, imageCount);
  const size = image.width !== null && image.height !== null ? `${image.width} × ${image.height} px` : "Size unknown";

  return (
    <li>
      <label
        className={`flex items-center gap-3 rounded-lg border border-default p-3 sm:gap-4 ${
          plan.ok ? "cursor-pointer" : "cursor-not-allowed"
        }`}
      >
        <Checkbox
          checked={plan.ok && checked}
          disabled={!plan.ok}
          onCheckedChange={onCheckedChange}
          aria-describedby={detailsId}
        />
        {/* The alt text names the checkbox. Alt text is often empty, so fall back to the role name. */}
        <Image
          src={image.url}
          alt={image.altText || label}
          width={56}
          height={56}
          className={`size-12 shrink-0 rounded-md bg-subtle object-contain sm:size-14 ${plan.ok ? "" : "opacity-60"}`}
        />
        <div id={detailsId} className="min-w-0 flex-1">
          <p className="typography-label text-primary">{label}</p>
          <p className="typography-body-sm text-secondary">
            {size}
            {plan.ok && ` → ${plan.width} × ${plan.height} px`}
          </p>
          {/* Shown here, not in the badge only, so a screen reader hears it with the checkbox. */}
          <p className="sr-only">
            {plan.ok ? (isMain ? "Required" : "Recommended") : UPSCALE_BLOCK_LABELS[plan.block]}
          </p>
        </div>
        <span aria-hidden="true" className="shrink-0">
          <UpscaleBadge plan={plan} isMain={isMain} />
        </span>
      </label>
    </li>
  );
}

/**
 * "Required" for a main image under the target size, since Google disapproves the product for it from
 * 31 January 2027; "Recommended" for an extra image, which Google then only stops showing. Otherwise why it cannot be
 * upscaled.
 */
function UpscaleBadge({ plan, isMain }: { plan: UpscalePlan; isMain: boolean }) {
  if (plan.ok) return isMain ? <Badge variant="error">Required</Badge> : <Badge variant="warning">Recommended</Badge>;
  if (plan.block === "meets-requirements") return <Badge variant="success">{UPSCALE_BLOCK_LABELS[plan.block]}</Badge>;
  return <span className="typography-body-sm text-secondary">{UPSCALE_BLOCK_LABELS[plan.block]}</span>;
}
