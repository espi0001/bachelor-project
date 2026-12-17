'use client';
/**
 * One AI alt text suggestion to approve, edit, reject or generate again: the product image next to the suggested text.
 * Used on the approval page, where it can be selected for Approve selected, and in the product page's alt text dialog.
 */

import { useId, useImperativeHandle, useState, type Ref } from "react";
import Image from "next/image";
import {
  approveAltTextSuggestion,
  regenerateAltTextSuggestion,
  rejectAltTextSuggestion,
  undoRejectAltTextSuggestion,
} from "@/app/approval/alt-text-actions";
import type { ApprovalResult } from "@/app/approval/actions";
import { ActionButton } from "@/components/action-button";
import type { ApprovalCardHandle, ApprovalChange, BulkOutcome } from "@/components/approval-card";
import { ImagePreview } from "@/components/image-preview";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { ALT_TEXT_MAX_LENGTH } from "@/lib/alt-text";
import type { AltTextDraftResult } from "@/lib/alt-text-suggestion";

type CardState = "draft" | "uploaded" | "rejected";

type AltTextApprovalCardProps = {
  /** The alt_text_suggestion row. */
  suggestionId: string;
  /** The suggested text the card starts with. The user can edit it before approving. */
  text: string;
  /** Names the suggestion shown, sent with Approve and Reject (see AltTextDraft). Generate again replaces it. */
  revision: string;
  /** The product image the text is for. Null if Instant no longer has it, e.g. it was deleted. */
  imageUrl: string | null;
  /** Names the image by its place, e.g. "Main image". */
  imageLabel: string;
  /** Null if the product no longer exists. */
  productTitle: string | null;
  /** False on the approval page, where the product's name is already the heading of the group the card is in. */
  showProductTitle?: boolean;
  /** h3 on the approval page and in the dialog, below their h2. */
  headingLevel?: "h2" | "h3";
  /** Called after Approve, Reject, Undo or Generate again changed the suggestion. */
  onChange?: (change: ApprovalChange) => void;
  /** The approval page's checkbox for Approve selected and Reject selected. Left out in the dialog. */
  selection?: { checked: boolean; onCheckedChange: (checked: boolean) => void; disabled: boolean };
  /**
   * Set by the approval page to run Approve selected and Reject selected on this card. `path` is the text the card
   * shows, so a bulk run skips a card whose text was edited after the user clicked.
   */
  ref?: Ref<ApprovalCardHandle>;
};

const IMAGE_CLASSES = "block aspect-square w-full rounded-md bg-subtle object-contain";

export function AltTextApprovalCard({
  suggestionId,
  text: initialText,
  revision: initialRevision,
  imageUrl,
  imageLabel,
  productTitle,
  showProductTitle = true,
  headingLevel: Heading = "h3",
  onChange,
  selection,
  ref,
}: AltTextApprovalCardProps) {
  const fieldId = useId();
  const counterId = useId();
  const productName = productTitle ?? "Deleted product";
  const imageAlt = `${imageLabel} of ${productName}`;
  // Images from the shop are on Shopify's CDN, which does not expire, so they go through the image optimizer. Images
  // uploaded to Instant have signed links that expire, so they are not cached.
  const isUnoptimized = !imageUrl?.startsWith("https://cdn.shopify.com/");

  const [state, setState] = useState<CardState>("draft");
  const [text, setText] = useState(initialText);
  const [revision, setRevision] = useState(initialRevision);
  const [isActing, setIsActing] = useState(false);
  const [bulkAction, setBulkAction] = useState<"approve" | "reject" | null>(null);
  const [bulkError, setBulkError] = useState<string | null>(null);
  // Only used to tell screen reader users that a new text arrived, since the badge does not change.
  const [lastChange, setLastChange] = useState<ApprovalChange | null>(null);

  const isDraft = state === "draft";
  const isRejected = state === "rejected";
  const trimmed = text.trim();
  const isTextValid = trimmed !== "" && trimmed.length <= ALT_TEXT_MAX_LENGTH;
  const isBusy = isActing || bulkAction !== null;

  function change(next: CardState, reported: ApprovalChange) {
    setBulkError(null);
    setState(next);
    setLastChange(reported);
    onChange?.(reported);
  }

  function handleApprove(result: ApprovalResult) {
    if (result.ok) change("uploaded", "uploaded");
  }

  function handleRejectOrUndo(result: ApprovalResult) {
    if (!result.ok) return;
    if (isRejected) change("draft", "undone");
    else change("rejected", "rejected");
  }

  function handleRegenerate(result: AltTextDraftResult) {
    if (!result.ok) return;
    setText(result.draft.text);
    setRevision(result.draft.revision);
    change("draft", "regenerated");
  }

  async function runBulk(
    kind: "approve" | "reject",
    action: () => Promise<ApprovalResult>,
    onResult: (result: ApprovalResult) => void,
  ): Promise<BulkOutcome> {
    setBulkAction(kind);
    setBulkError(null);
    try {
      const result = await action();
      onResult(result);
      if (!result.ok) setBulkError(result.error);
      return result.ok ? "done" : "failed";
    } catch {
      setBulkError("Could not reach the server. Try again.");
      return "failed";
    } finally {
      setBulkAction(null);
    }
  }

  // The same conditions as the card's own buttons, so a bulk action never does what the card would not allow.
  useImperativeHandle(ref, () => ({
    path: trimmed,
    approve: async (expectedText) =>
      !isDraft || !isTextValid || isBusy || trimmed !== expectedText
        ? "skipped"
        : runBulk("approve", () => approveAltTextSuggestion(suggestionId, revision, trimmed), handleApprove),
    reject: async (expectedText) =>
      !isDraft || isBusy || trimmed !== expectedText
        ? "skipped"
        : runBulk("reject", () => rejectAltTextSuggestion(suggestionId, revision), handleRejectOrUndo),
  }));

  return (
    // A container like the image card, so it lays itself out by the space it gets on the page or in the dialog.
    <div className="@container">
      <Card as="article" className="flex flex-col gap-4 p-5 @3xl:flex-row @3xl:items-start">
        {selection && (
          <Checkbox
            checked={selection.checked}
            onCheckedChange={selection.onCheckedChange}
            disabled={selection.disabled}
            aria-label={`Select alt text for ${imageLabel.toLowerCase()} of ${productName}`}
          />
        )}
        {/* A rejected alt text is done with, so its card shrinks to the heading, the badge and Undo. Left out by a
            condition in the same place, so React keeps the Undo button and keyboard focus stays on it. */}
        {!isRejected && (
          <div className="w-32 shrink-0 @3xl:w-37.5">
            {imageUrl ? (
              <ImagePreview src={imageUrl} alt={imageAlt} unoptimized={isUnoptimized} className="w-full">
                <Image
                  src={imageUrl}
                  alt={imageAlt}
                  width={352}
                  height={352}
                  unoptimized={isUnoptimized}
                  className={IMAGE_CLASSES}
                />
              </ImagePreview>
            ) : (
              <div
                className={`${IMAGE_CLASSES} flex items-center justify-center p-2 text-center typography-caption text-secondary dark:text-zinc-400`}
              >
                Preview unavailable
              </div>
            )}
          </div>
        )}

        <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
          <Heading className="typography-heading-section text-primary dark:text-zinc-100">
            Alt text · {imageLabel}
          </Heading>
          {showProductTitle && (
            <p className="typography-body-sm text-secondary dark:text-zinc-400">
              {productTitle ?? "This product no longer exists."}
            </p>
          )}

          {isDraft && bulkAction === null ? (
            <div className="flex w-full flex-col gap-1">
              <label htmlFor={fieldId} className="typography-label text-primary dark:text-zinc-100">
                Suggested by Instant&apos;s AI
              </label>
              <textarea
                id={fieldId}
                value={text}
                onChange={(event) => setText(event.target.value)}
                readOnly={isBusy}
                maxLength={ALT_TEXT_MAX_LENGTH}
                rows={3}
                aria-describedby={counterId}
                className="w-full resize-y rounded-lg border border-default bg-surface px-3 py-2 typography-body-sm text-primary focus-ring dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-100"
              />
              <p id={counterId} className="typography-caption-sm text-secondary dark:text-zinc-400">
                {text.length} / {ALT_TEXT_MAX_LENGTH} characters
              </p>
            </div>
          ) : (
            !isRejected && (
              <p className="typography-body-sm wrap-anywhere text-primary dark:text-zinc-100">{trimmed}</p>
            )
          )}

          {/* Announced when it changes, so screen reader users hear the result of the button they clicked. */}
          <div aria-live="polite">
            {bulkAction === "approve" ? (
              <Badge variant="warning">Saving…</Badge>
            ) : bulkAction === "reject" ? (
              <Badge variant="warning">Rejecting…</Badge>
            ) : state === "uploaded" ? (
              <Badge variant="success">Uploaded</Badge>
            ) : (
              isRejected && <Badge variant="warning">Rejected</Badge>
            )}
            {lastChange === "regenerated" && <span className="sr-only">New alt text suggested.</span>}
          </div>
          {/* The same words as an uploaded image: the merchant sends it to the shop with a Release in Instant's Review. */}
          {state === "uploaded" && bulkAction === null && (
            <p className="typography-body-sm text-secondary dark:text-zinc-400">Waiting for a Release in Instant.</p>
          )}
          {bulkError && (
            <p role="alert" className="typography-caption text-error dark:text-red-400">
              {bulkError}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2 @3xl:w-40">
          {!isRejected && (
            <ActionButton
              action={approveAltTextSuggestion.bind(null, suggestionId, revision, trimmed)}
              variant="primary"
              label="Approve"
              pendingLabel="Saving…"
              onResult={handleApprove}
              onPendingChange={setIsActing}
              key={state}
              // isBusy on every button: Generate again with Approve or Reject at once would give conflicting results.
              disabled={!isDraft || !isTextValid || isBusy}
            />
          )}
          {isDraft && !isTextValid && (
            <p className="typography-body-sm text-secondary dark:text-zinc-400">Write an alt text to approve it.</p>
          )}
          {isDraft && (
            <ActionButton
              action={regenerateAltTextSuggestion.bind(null, suggestionId)}
              variant="secondary"
              label="Generate again"
              pendingLabel="Generating…"
              onResult={handleRegenerate}
              onPendingChange={setIsActing}
              disabled={isBusy}
            />
          )}
          {/* Reject turns into Undo on the same button, so keyboard focus stays on it after rejecting. */}
          <ActionButton
            action={
              isRejected
                ? undoRejectAltTextSuggestion.bind(null, suggestionId)
                : rejectAltTextSuggestion.bind(null, suggestionId, revision)
            }
            variant="secondary"
            label={isRejected ? "Undo reject" : "Reject"}
            pendingLabel={isRejected ? "Undoing…" : "Rejecting…"}
            onResult={handleRejectOrUndo}
            onPendingChange={setIsActing}
            disabled={state === "uploaded" || isBusy}
          />
        </div>
      </Card>
    </div>
  );
}
