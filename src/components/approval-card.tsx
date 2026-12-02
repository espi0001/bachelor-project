'use client';
/**
 * One generated image to approve, reject, un-reject or generate again: the original next to the generated image (each
 * can be enlarged), its type, product, colour check and actions. Used on the approval page and in the generate dialog.
 */

import { useState } from "react";
import Image from "next/image";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/action-button";
import { ImagePreview } from "@/components/image-preview";
import { colorCheck } from "@/lib/color-check";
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

type ApprovalCardProps = {
  imageId: string;
  /** True while the image is being uploaded, e.g. started from another tab. Shows no buttons, since the server refuses them. */
  uploading?: boolean;
  /** True if the image is approved but its upload to Shopify failed when the card was loaded. Shows Retry instead of Approve. */
  uploadFailed: boolean;
  /** Called after Approve, Retry, Reject, Undo or Generate again changed the image. */
  onChange?: (change: ApprovalChange) => void;
  /** Shown as the heading, e.g. "Packshot". */
  typeLabel: string;
  /** h2 on the approval page (below its h1), h3 in the dialog (below its h2 title). */
  headingLevel?: "h2" | "h3";
  /** Null if the product was deleted in Shopify. */
  productTitle: string | null;
  /** A Shopify image, or a signed link to a source uploaded from the device. Null if that file is missing in Storage. */
  originalUrl: string | null;
  /** Null if the file is missing in Storage, so no signed link could be made. Replaced on the card by Generate again. */
  generatedUrl: string | null;
  /** The file shown, sent with Approve, Reject and Generate again so they refuse if the row has a newer file. */
  storagePath: string;
  /** When the image was generated. Left out in the generate dialog, where every image was just made. */
  generatedAt?: Date;
  /** See generated_image.color_difference. Null when not checked. Replaced on the card by Generate again. */
  colorDifference: number | null;
};

// Vercel runs in UTC, so the time zone is set here to show the time the shop sees. A fixed zone also makes the server
// and browser render the same text, so hydration does not mismatch.
const GENERATED_AT_FORMAT = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Copenhagen",
});

/** The size an image takes in the card. On an enlargeable image it goes on the button around it. */
const IMAGE_SIZE_CLASSES = "w-full @3xl:w-44";
/** block: an inline image inside the button would leave a gap below it for text descenders. */
const IMAGE_CLASSES = "block aspect-square w-full rounded-md bg-subtle object-contain";

export function ApprovalCard({
  imageId,
  uploading = false,
  uploadFailed,
  onChange,
  typeLabel,
  headingLevel: Heading = "h2",
  productTitle,
  originalUrl,
  generatedUrl,
  storagePath,
  generatedAt,
  colorDifference,
}: ApprovalCardProps) {
  const productName = productTitle ?? "Deleted product";
  const originalAlt = `Original image of ${productName}`;
  const generatedAlt = `Generated ${typeLabel.toLowerCase()} of ${productName}`;
  // Shopify images go through the image optimizer. A signed Storage link expires, so it is not cached.
  const isOriginalUnoptimized = !originalUrl?.startsWith("https://cdn.shopify.com/");
  // The card keeps its own state, so a handled image stays visible with its result until the next page load.
  const [state, setState] = useState<CardState>(uploadFailed ? "uploadFailed" : "draft");
  const isUploaded = state === "uploaded";
  const isRejected = state === "rejected";
  // Generate again swaps the file on the same row, so the card swaps the image instead of the parent re-rendering it.
  const [imageUrl, setImageUrl] = useState(generatedUrl);
  const [shownPath, setShownPath] = useState(storagePath);
  const [shownGeneratedAt, setShownGeneratedAt] = useState(generatedAt);
  const [shownColorDifference, setShownColorDifference] = useState(colorDifference);
  const shownColorCheck = colorCheck(shownColorDifference);
  // Approve and Reject wait while a new image is generated: the one they would act on is about to be replaced.
  const [isRegenerating, setIsRegenerating] = useState(false);
  // Only used to tell screen reader users that a new image arrived, since the badge may not change.
  const [lastChange, setLastChange] = useState<ApprovalChange | null>(null);

  function change(next: CardState, reported: ApprovalChange) {
    setState(next);
    setLastChange(reported);
    onChange?.(reported);
  }

  function handleRegenerate(result: RegenerateResult) {
    if (!result.ok) return;
    setImageUrl(result.imageUrl);
    setShownPath(result.storagePath);
    setShownColorDifference(result.colorDifference);
    // Only a card that shows a date gets the new one; the dialog shows none.
    if (shownGeneratedAt) setShownGeneratedAt(result.generatedAt);
    // The new image has not been reviewed, so it is a draft again, also if the old one was rejected.
    change("draft", "regenerated");
  }

  function handleUpload(result: ApprovalResult) {
    if (result.ok) change("uploaded", "uploaded");
    else if (result.uploadFailed) change("uploadFailed", "uploadFailed");
  }

  function handleRejectOrUndo(result: ApprovalResult) {
    if (!result.ok) return;
    // Undo always gives a draft, also for a failed upload that was rejected (see undoReject).
    if (isRejected) change("draft", "undone");
    else change("rejected", "rejected");
  }

  return (
    // Container queries (@3xl:) instead of screen breakpoints (md:): the card is used both on a full page and
    // in a dialog, so it lays itself out by the space it gets. A container query only applies to the
    // container's children, so the wrapper is the container and the article inside it changes layout.
    <div className="@container">
      <article className="flex flex-col gap-6 rounded-lg border border-default bg-surface p-6 @3xl:flex-row @3xl:items-center">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 @3xl:flex @3xl:gap-6">
          {originalUrl ? (
            <ImagePreview
              src={originalUrl}
              alt={originalAlt}
              unoptimized={isOriginalUnoptimized}
              className={IMAGE_SIZE_CLASSES}
            >
              <Image
                src={originalUrl}
                alt={originalAlt}
                width={352}
                height={352}
                unoptimized={isOriginalUnoptimized}
                className={IMAGE_CLASSES}
              />
            </ImagePreview>
          ) : (
            <PreviewUnavailable />
          )}
          {/* Decorative: the alt texts already say which image is the original and which is generated. */}
          <span aria-hidden="true" className="typography-heading-section text-secondary">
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

        <div className="flex flex-1 flex-col items-start gap-2">
          <Heading className="typography-heading-section text-primary">{typeLabel}</Heading>
          <p className="typography-body-sm text-secondary">
            {productTitle ?? "This product was deleted in Shopify."}
          </p>
          {shownGeneratedAt && (
            <p className="typography-caption-sm text-secondary">
              Generated{" "}
              <time dateTime={shownGeneratedAt.toISOString()}>{GENERATED_AT_FORMAT.format(shownGeneratedAt)}</time>
            </p>
          )}
          {/* Announced when it changes, so screen reader users hear the result of the button they clicked. */}
          <div aria-live="polite">
            {isUploaded ? (
              <Badge variant="success">Uploaded to Shopify</Badge>
            ) : isRejected ? (
              <Badge variant="warning">Rejected</Badge>
            ) : uploading ? (
              <Badge variant="warning">Uploading…</Badge>
            ) : state === "uploadFailed" ? (
              <Badge variant="error">Upload failed</Badge>
            ) : shownColorCheck === "differs" ? (
              <Badge variant="warning">Colour may differ</Badge>
            ) : shownColorCheck === "matches" ? (
              <Badge variant="success">Colour matches</Badge>
            ) : null}
            {/* Only on a draft: once it is handled, the badge shows the result instead. */}
            {state === "draft" && !uploading && shownColorCheck === "differs" && (
              <p className="mt-2 typography-caption-sm text-secondary">
                The product&apos;s colour looks different from the original. Compare them before approving.
              </p>
            )}
            {lastChange === "regenerated" && <span className="sr-only">New image generated.</span>}
          </div>
        </div>

        {!uploading && (
          <div className="flex flex-col gap-2 @3xl:w-40">
            {/* One button that changes label and action, not two buttons swapped by a condition: React then keeps
                its state when a failed Approve turns the card into "Upload failed", so the error stays visible. */}
            <ActionButton
              action={state === "uploadFailed" ? retryUpload.bind(null, imageId) : approveImage.bind(null, imageId, shownPath)}
              variant="primary"
              label={state === "uploadFailed" ? "Retry upload" : "Approve"}
              pendingLabel="Uploading…"
              onResult={handleUpload}
              key={`${isRejected}-${isUploaded}`}
              // A rejected image must be undone first; the server refuses to approve it.
              disabled={isUploaded || isRejected || isRegenerating || (state !== "uploadFailed" && !imageUrl)}
            />
            {state === "draft" && !imageUrl && !isRegenerating && (
              <p className="typography-body-sm text-secondary">
                Preview unavailable. Use Generate again to get a preview before approving.
              </p>
            )}
            {/* Hidden on a failed upload, which is already approved. Allowed on a rejected image: "not this one,
                try again" is the natural next step after rejecting. */}
            {state !== "uploadFailed" && (
              <ActionButton
                action={regenerateImage.bind(null, imageId, shownPath)}
                variant="secondary"
                label="Generate again"
                pendingLabel="Generating…"
                onResult={handleRegenerate}
                onPendingChange={setIsRegenerating}
                disabled={isUploaded}
              />
            )}
            {/* Reject turns into Undo on the same button, so keyboard focus stays on it after rejecting. */}
            <ActionButton
              action={isRejected ? undoReject.bind(null, imageId) : rejectImage.bind(null, imageId, shownPath)}
              variant="secondary"
              label={isRejected ? "Undo reject" : "Reject"}
              pendingLabel={isRejected ? "Undoing…" : "Rejecting…"}
              onResult={handleRejectOrUndo}
              disabled={isUploaded || isRegenerating}
            />
          </div>
        )}
      </article>
    </div>
  );
}

/** Takes an image's place when its file is missing, so the layout stays the same. */
function PreviewUnavailable() {
  return (
    <div
      className={`${IMAGE_SIZE_CLASSES} ${IMAGE_CLASSES} flex items-center justify-center p-2 text-center typography-caption text-secondary`}
    >
      Preview unavailable
    </div>
  );
}
