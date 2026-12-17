'use client';
/**
 * One generated image to approve, reject, un-reject or generate again: the original next to the generated image, its
 * type, product, requirement check and actions. On the approval page it can also be selected for Approve selected.
 */

import { useImperativeHandle, useState, type Ref } from "react";
import Image from "next/image";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { generatedImageStatus } from "@/components/image-issues/image-status";
import { IssueSummary } from "@/components/image-issues/issue-summary";
import type { GeneratedImageSize } from "@/lib/image-requirements";
import type { CropArea } from "@/lib/source-image";
import { ActionButton } from "@/components/action-button";
import { useActivityRow } from "@/components/activity/activity-provider";
import { CroppedImage } from "@/components/cropped-image";
import { ImagePreview } from "@/components/image-preview";
import {
  approveImage,
  regenerateImage,
  rejectImage,
  retryUpload,
  undoReject,
  type ApprovalResult,
  type RegenerateResult,
} from "@/app/approval/actions";

/** What happened to an image on this card, for callers that track it too (the generate dialog). */
export type ApprovalChange = "uploaded" | "rejected" | "uploadFailed" | "undone" | "regenerated";

/** Where the image is on this card. "draft" also covers a rejection that was undone. */
type CardState = "draft" | "uploaded" | "rejected" | "uploadFailed";

/** What Approve selected or Reject selected did to one card. "skipped": the image's state does not allow it. */
export type BulkOutcome = "done" | "failed" | "skipped";

/**
 * Lets the approval page run Approve or Reject on many cards at once. The card runs the same server action as its own
 * button, so it shows the result, and its state stays the one source of truth for the image.
 */
export type ApprovalCardHandle = {
  /** The storage path of the image the card shows now. Changes when Generate again finishes. */
  path: string;
  /** Each skips the card if it no longer shows `expectedPath`, so a bulk run never acts on an image nobody has seen. */
  approve: (expectedPath: string) => Promise<BulkOutcome>;
  reject: (expectedPath: string) => Promise<BulkOutcome>;
};

type ApprovalCardProps = {
  imageId: string;
  /** True while the image is being uploaded, e.g. started from another tab. Shows no buttons, since the server refuses them. */
  uploading?: boolean;
  /** True if the image is approved but its upload to Instant failed when the card was loaded. Shows Retry instead of Approve. */
  uploadFailed: boolean;
  /** Called after Approve, Retry, Reject, Undo or Generate again changed the image. */
  onChange?: (change: ApprovalChange) => void;
  /** Called after Generate again with whether the new image can be shown. Without a preview the card cannot approve it. */
  onPreviewChange?: (hasPreview: boolean) => void;
  /** Shown as the heading, e.g. "Packshot". */
  typeLabel: string;
  /**
   * The visual tone of voice the image was made with, e.g. "Urban", shown under the heading. Null or left out if not
   * recorded, or the type uses none (e.g. upscale).
   */
  toneOfVoice?: string | null;
  /** True for an upscaled image, so Generate again says "Upscaling…" while it works. */
  isUpscale?: boolean;
  /** h2 on the approval page (below its h1), h3 in the dialog (below its h2 title). */
  headingLevel?: "h2" | "h3";
  /** Null if the product no longer exists. */
  productTitle: string | null;
  /** False on the approval page, where the product's name is already the heading of the group the card is in. */
  showProductTitle?: boolean;
  /** A product image, or a signed link to a source uploaded from the device. Null if that file is missing. */
  originalUrl: string | null;
  /** The part of the original the AI got, or null for the whole image. Only that part is shown. */
  originalCrop?: CropArea | null;
  /** Null if the file is missing in Storage, so no signed link could be made. Replaced on the card by Generate again. */
  generatedUrl: string | null;
  /** The file shown, sent with Approve, Reject and Generate again so they refuse if the row has a newer file. */
  storagePath: string;
  /** When the image was generated. Left out in the generate dialog, where every image was just made. */
  generatedAt?: Date;
  /** The file's size, checked against the image rules. Null for an image generated before sizes were saved. */
  size: GeneratedImageSize | null;
  /** The approval page's checkbox for Approve selected and Reject selected. Left out in the generate dialog. */
  selection?: { checked: boolean; onCheckedChange: (checked: boolean) => void; disabled: boolean };
  /** Set by the approval page to run Approve selected and Reject selected on this card. */
  ref?: Ref<ApprovalCardHandle>;
};

// Vercel runs in UTC, so the time zone is set here to show the time the shop sees. A fixed zone also makes the server
// and browser render the same text, so hydration does not mismatch.
const GENERATED_AT_FORMAT = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Copenhagen",
});

/** The size an image takes in the card. On an enlargeable image it goes on the button around it. */
const IMAGE_SIZE_CLASSES = "w-full @3xl:w-37.5";
const IMAGE_BOX_CLASSES = "aspect-square w-full rounded-md bg-subtle";
/** block: an inline image inside the button would leave a gap below it for text descenders. */
const IMAGE_CLASSES = `block object-contain ${IMAGE_BOX_CLASSES}`;

export function ApprovalCard({
  imageId,
  uploading = false,
  uploadFailed,
  onChange,
  onPreviewChange,
  typeLabel,
  toneOfVoice,
  isUpscale = false,
  headingLevel: Heading = "h2",
  productTitle,
  showProductTitle = true,
  originalUrl,
  originalCrop,
  generatedUrl,
  storagePath,
  generatedAt,
  size,
  selection,
  ref,
}: ApprovalCardProps) {
  const productName = productTitle ?? "Deleted product";
  const originalAlt = `Original image of ${productName}`;
  const generatedAlt = `Generated ${typeLabel.toLowerCase()} of ${productName}`;
  // Images Instant got from the shop are on Shopify's CDN, which does not expire, so they go through the image optimizer.
  // Images uploaded to Instant, and Storage's links, are signed and expire, so they are not cached.
  const isOriginalUnoptimized = !originalUrl?.startsWith("https://cdn.shopify.com/");
  // The card keeps its own state, so a handled image stays visible with its result until the next page load.
  const [state, setState] = useState<CardState>(uploadFailed ? "uploadFailed" : "draft");
  const isUploaded = state === "uploaded";
  const isRejected = state === "rejected";
  // Generate again swaps the file on the same row, so the card swaps the image instead of the parent re-rendering it.
  const [imageUrl, setImageUrl] = useState(generatedUrl);
  const [shownPath, setShownPath] = useState(storagePath);
  const [shownGeneratedAt, setShownGeneratedAt] = useState(generatedAt);
  // Generate again records it again, e.g. when the organization's own details changed in between.
  const [shownToneOfVoice, setShownToneOfVoice] = useState(toneOfVoice ?? null);
  const [shownSize, setShownSize] = useState(size);
  const requirements = generatedImageStatus(shownSize);
  // Approve and Reject wait while a new image is generated: the one they would act on is about to be replaced.
  const [isRegenerating, setIsRegenerating] = useState(false);
  // Only used to tell screen reader users that a new image arrived, since the badge may not change.
  const [lastChange, setLastChange] = useState<ApprovalChange | null>(null);

  // Set while Approve selected or Reject selected runs on this card, which does not go through its own buttons.
  const [bulkAction, setBulkAction] = useState<"approve" | "reject" | null>(null);
  const [bulkError, setBulkError] = useState<string | null>(null);
  // True while the card's own Approve, Retry, Reject or Undo runs, so a bulk action skips the card meanwhile.
  const [isActing, setIsActing] = useState(false);
  // Rows in the corner message, so the user sees the result of an upload or Generate again also after leaving the page.
  // Reject and Undo only show on the card.
  const uploadRow = useActivityRow();
  const regenerateRow = useActivityRow();

  function change(next: CardState, reported: ApprovalChange) {
    // A later result replaces the bulk run's error. runBulk sets it again after this if the bulk run itself failed.
    setBulkError(null);
    setState(next);
    setLastChange(reported);
    onChange?.(reported);
  }

  function handleRegeneratePending(isPending: boolean) {
    setIsRegenerating(isPending);
    if (isPending) regenerateRow.begin({ kind: isUpscale ? "upscaled" : "generated", typeLabel, productTitle });
    // Only still open if the call itself failed: handleRegenerate ends the row on every result.
    else regenerateRow.end(false);
  }

  function handleRegenerate(result: RegenerateResult) {
    regenerateRow.end(result.ok);
    if (!result.ok) return;
    setImageUrl(result.imageUrl);
    onPreviewChange?.(result.imageUrl !== null);
    setShownPath(result.storagePath);
    setShownSize(result.size);
    setShownToneOfVoice(result.toneOfVoice);
    // Only a card that shows a date gets the new one; the dialog shows none.
    if (shownGeneratedAt) setShownGeneratedAt(result.generatedAt);
    // The new image has not been reviewed, so it is a draft again, also if the old one was rejected.
    change("draft", "regenerated");
  }

  function handleUploadPending(isPending: boolean) {
    setIsActing(isPending);
    if (isPending) uploadRow.begin({ kind: "uploaded", typeLabel, productTitle });
    // Only still open if the call itself failed: handleUpload ends the row on every result.
    else uploadRow.end(false);
  }

  function handleUpload(result: ApprovalResult) {
    uploadRow.end(result.ok);
    if (result.ok) change("uploaded", "uploaded");
    else if (result.uploadFailed) change("uploadFailed", "uploadFailed");
  }

  function handleRejectOrUndo(result: ApprovalResult) {
    if (!result.ok) return;
    // Undo always gives a draft, also for a failed upload that was rejected (see undoReject).
    if (isRejected) change("draft", "undone");
    else change("rejected", "rejected");
  }

  async function runBulk(
    kind: "approve" | "reject",
    action: () => Promise<ApprovalResult>,
    onResult: (result: ApprovalResult) => void,
  ): Promise<BulkOutcome> {
    setBulkAction(kind);
    setBulkError(null);
    if (kind === "approve") uploadRow.begin({ kind: "uploaded", typeLabel, productTitle });
    try {
      const result = await action();
      onResult(result);
      if (!result.ok) setBulkError(result.error);
      return result.ok ? "done" : "failed";
    } catch {
      // The call itself failed (e.g. lost connection or the app was redeployed), as in ActionButton.
      setBulkError("Could not reach the server. Try again.");
      return "failed";
    } finally {
      // Only still open if the call itself failed: handleUpload ends the row on every result.
      if (kind === "approve") uploadRow.end(false);
      setBulkAction(null);
    }
  }

  // The same conditions as the card's own buttons, so a bulk action never does what the card would not allow.
  const isBusy = uploading || isRegenerating || isActing || bulkAction !== null;
  useImperativeHandle(ref, () => ({
    path: shownPath,
    approve: async (expectedPath) =>
      // Only drafts: a failed upload needs Retry, which the user should choose on purpose.
      state !== "draft" || !imageUrl || isBusy || shownPath !== expectedPath
        ? "skipped"
        : runBulk("approve", () => approveImage(imageId, shownPath), handleUpload),
    reject: async (expectedPath) =>
      (state !== "draft" && state !== "uploadFailed") || isBusy || shownPath !== expectedPath
        ? "skipped"
        : runBulk("reject", () => rejectImage(imageId, shownPath), handleRejectOrUndo),
  }));

  return (
    // Container queries (@3xl:) instead of screen breakpoints (md:): the card is used both on a full page and
    // in a dialog, so it lays itself out by the space it gets. A container query only applies to the
    // container's children, so the wrapper is the container and the article inside it changes layout.
    <div className="@container">
      <Card as="article" className="flex flex-col gap-4 p-5 @3xl:flex-row @3xl:items-center">
        {selection && (
          <Checkbox
            checked={selection.checked}
            onCheckedChange={selection.onCheckedChange}
            disabled={selection.disabled}
            aria-label={`Select ${typeLabel.toLowerCase()} of ${productName}`}
          />
        )}
        {/* A rejected image is done with, so its card shrinks to the heading, the badge and Undo. Left out by a
            condition in the same place, so React keeps the Undo button and keyboard focus stays on it. */}
        {!isRejected && (
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 @3xl:flex">
            {originalUrl ? (
              <ImagePreview
                src={originalUrl}
                alt={originalAlt}
                crop={originalCrop}
                unoptimized={isOriginalUnoptimized}
                className={IMAGE_SIZE_CLASSES}
              >
                <CroppedImage
                  src={originalUrl}
                  alt={originalAlt}
                  crop={originalCrop}
                  displaySize={352}
                  unoptimized={isOriginalUnoptimized}
                  className={IMAGE_BOX_CLASSES}
                />
              </ImagePreview>
            ) : (
              <PreviewUnavailable />
            )}
            {/* Decorative: the alt texts already say which image is the original and which is generated. */}
            <span aria-hidden="true" className="typography-heading-page text-secondary dark:text-zinc-400">
              →
            </span>
            {imageUrl ? (
              // unoptimized: a signed link expires, so the image optimizer should not fetch and cache it.
              <ImagePreview src={imageUrl} alt={generatedAlt} unoptimized className={IMAGE_SIZE_CLASSES}>
                <Image
                  src={imageUrl}
                  alt={generatedAlt}
                  width={352}
                  height={352}
                  unoptimized
                  className={IMAGE_CLASSES}
                />
              </ImagePreview>
            ) : (
              <PreviewUnavailable />
            )}
          </div>
        )}

        <div className="flex flex-1 flex-col items-start gap-2">
          <Heading className="typography-heading-section text-primary dark:text-zinc-100">{typeLabel}</Heading>
          {shownToneOfVoice && (
            <p className="typography-caption-sm text-secondary dark:text-zinc-400">
              Visual tone of voice: {shownToneOfVoice}
            </p>
          )}
          {showProductTitle && (
            <p className="typography-body-sm text-secondary dark:text-zinc-400">
              {productTitle ?? "This product no longer exists."}
            </p>
          )}
          {shownGeneratedAt && !isRejected && (
            <p className="typography-caption-sm text-secondary dark:text-zinc-400">
              Generated{" "}
              <time dateTime={shownGeneratedAt.toISOString()}>{GENERATED_AT_FORMAT.format(shownGeneratedAt)}</time>
            </p>
          )}
          {/* Announced when it changes, so screen reader users hear the result of the button they clicked. */}
          <div aria-live="polite">
            {bulkAction === "approve" ? (
              <Badge variant="warning">Uploading…</Badge>
            ) : bulkAction === "reject" ? (
              <Badge variant="warning">Rejecting…</Badge>
            ) : isUploaded ? (
              <Badge variant="success">Uploaded</Badge>
            ) : isRejected ? (
              <Badge variant="warning">Rejected</Badge>
            ) : uploading ? (
              <Badge variant="warning">Uploading…</Badge>
            ) : state === "uploadFailed" ? (
              <Badge variant="error">Upload failed</Badge>
            ) : (
              <Badge variant={requirements.status.variant}>{requirements.status.label}</Badge>
            )}
            {lastChange === "regenerated" && <span className="sr-only">New image generated.</span>}
          </div>
          {/* The app only knows the image is in Instant. The merchant sends it to the shop with a Release in Instant's
              Review, so the card does not say "in the shop". */}
          {isUploaded && bulkAction === null && (
            <p className="typography-body-sm text-secondary">Waiting for a Release in Instant.</p>
          )}
          {state === "draft" && !uploading && bulkAction === null && requirements.lines.length > 0 && (
            <IssueSummary issues={requirements.lines} />
          )}
          {bulkError && (
            <p role="alert" className="typography-caption text-error dark:text-red-400">
              {bulkError}
            </p>
          )}
        </div>

        {!uploading && (
          <div className="flex flex-col gap-2 @3xl:w-40">
            {/* One button that changes label and action, not two buttons swapped by a condition: React then keeps
                its state when a failed Approve turns the card into "Upload failed", so the error stays visible. */}
            {!isRejected && (
              <ActionButton
                action={state === "uploadFailed" ? retryUpload.bind(null, imageId) : approveImage.bind(null, imageId, shownPath)}
                variant="primary"
                label={state === "uploadFailed" ? "Retry upload" : "Approve"}
                pendingLabel="Uploading…"
                onResult={handleUpload}
                onPendingChange={handleUploadPending}
                // Remounted when the image is uploaded, so an old error from the button does not stay on the card.
                key={String(isUploaded)}
                disabled={
                  isUploaded || isRegenerating || bulkAction !== null || (state !== "uploadFailed" && !imageUrl)
                }
              />
            )}
            {state === "draft" && !imageUrl && !isRegenerating && (
              <p className="typography-body-sm text-secondary dark:text-zinc-400">
                Preview unavailable. Use Generate again to get a preview before approving.
              </p>
            )}
            {/* Hidden on a failed upload, which is already approved, and on a rejected image, whose card only keeps
                Undo. */}
            {state !== "uploadFailed" && !isRejected && (
              <ActionButton
                action={regenerateImage.bind(null, imageId, shownPath)}
                variant="secondary"
                label="Generate again"
                pendingLabel={isUpscale ? "Upscaling…" : "Generating…"}
                onResult={handleRegenerate}
                onPendingChange={handleRegeneratePending}
                disabled={isUploaded || bulkAction !== null}
              />
            )}
            {/* Reject turns into Undo on the same button, so keyboard focus stays on it after rejecting. */}
            <ActionButton
              action={isRejected ? undoReject.bind(null, imageId) : rejectImage.bind(null, imageId, shownPath)}
              variant="secondary"
              label={isRejected ? "Undo reject" : "Reject"}
              pendingLabel={isRejected ? "Undoing…" : "Rejecting…"}
              onResult={handleRejectOrUndo}
              onPendingChange={setIsActing}
              disabled={isUploaded || isRegenerating || bulkAction !== null}
            />
          </div>
        )}
      </Card>
    </div>
  );
}

/** Takes an image's place when its file is missing, so the layout stays the same. */
function PreviewUnavailable() {
  return (
    <div
      className={`${IMAGE_SIZE_CLASSES} ${IMAGE_CLASSES} flex items-center justify-center p-2 text-center typography-caption text-secondary dark:text-zinc-400`}
    >
      Preview unavailable
    </div>
  );
}
