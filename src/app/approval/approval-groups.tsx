'use client';
/**
 * The approval page's content (Figma "Approval", 546:2299): header, a product search, a sticky bar with Select all and
 * bulk Approve and Reject, and the waiting images and alt texts grouped by product, each with a checkbox. Scrolls to
 * the product group named in the URL's hash.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  ApprovalCard,
  type ApprovalCardHandle,
  type ApprovalChange,
  type BulkOutcome,
} from "@/components/approval-card";
import { AltTextApprovalCard } from "@/components/alt-text-approval-card";
import { PageHeader } from "@/components/page-header";
import { SearchField } from "@/components/search-field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { approvalGroupId } from "@/lib/approval-url";
import type { GeneratedImageSize } from "@/lib/image-requirements";
import type { CropArea } from "@/lib/source-image";

export type ApprovalImage = {
  id: string;
  uploading: boolean;
  uploadFailed: boolean;
  typeLabel: string;
  /** The visual tone of voice it was made with, e.g. "Urban". Null if not recorded or the type uses none. */
  toneOfVoice: string | null;
  isUpscale: boolean;
  originalUrl: string | null;
  /** The part of the original the AI got, or null for the whole image. */
  originalCrop: CropArea | null;
  generatedUrl: string | null;
  storagePath: string;
  generatedAt: Date;
  /** Null for images generated before the size was saved; the card shows them as not checked. */
  size: GeneratedImageSize | null;
};

/** An AI alt text draft for one of the product's images. */
export type ApprovalAltText = {
  /** The alt_text_suggestion row. */
  id: string;
  text: string;
  /** Names the suggestion shown, sent with Approve and Reject. */
  revision: string;
  /** The image the text is for. Null if it is no longer on the product. */
  imageUrl: string | null;
  /** Names the image by its place, e.g. "Main image". */
  imageLabel: string;
};

export type ApprovalGroup = {
  /** The Instant product id, unique per group. */
  productId: string;
  /** Null if the product no longer exists in Instant. */
  productTitle: string | null;
  /** The product page's URL. Null if the product was deleted, so there is no page to open. */
  productHref: string | null;
  images: ApprovalImage[];
  altTexts: ApprovalAltText[];
};

/**
 * One card on the page. `key` names it in the selection and the bulk runs: an image's id, or "alt-" and the alt text's
 * id, since both ids are numbers from different tables.
 */
type ApprovalItem =
  | { key: string; kind: "image"; image: ApprovalImage }
  | { key: string; kind: "altText"; altText: ApprovalAltText };

function itemsOf(group: ApprovalGroup): ApprovalItem[] {
  return [
    ...group.images.map((image) => ({ key: image.id, kind: "image" as const, image })),
    ...group.altTexts.map((altText) => ({ key: `alt-${altText.id}`, kind: "altText" as const, altText })),
  ];
}

type ApprovalGroupsProps = {
  title: string;
  /**
   * What approving does, shown in the header after the count of what is awaiting approval. The count is made here, so
   * it goes down as cards are handled.
   */
  explanation: string;
  /** In the order to show them: groups with a failed upload first (see the page's query). */
  groups: ApprovalGroup[];
};

type BulkKind = "approve" | "reject";

const DELETED_PRODUCT_TITLE = "Deleted product";
/** Instant is called once per approved image, so a few at a time keeps a long selection from hitting its rate limit. */
const BULK_CONCURRENCY = 3;
const NOTHING_SELECTED_ID = "approval-nothing-selected";
const NOTHING_TO_APPROVE_ID = "approval-nothing-to-approve";

export function ApprovalGroups({ title, explanation, groups }: ApprovalGroupsProps) {
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  // What happened to each image since the page loaded, reported by its card. An uploaded or rejected image cannot be
  // selected any more, the same way its card no longer offers Approve.
  const [changes, setChanges] = useState<Record<string, ApprovalChange>>({});
  // Whether the card can show its image after Generate again, which can save a new file without a link to show it.
  const [previews, setPreviews] = useState<Record<string, boolean>>({});
  const [runningBulk, setRunningBulk] = useState<BulkKind | null>(null);
  const [bulkSummary, setBulkSummary] = useState("");
  // Each card's handle, so Approve selected and Reject selected can run the card's own action.
  const cardHandles = useRef(new Map<string, ApprovalCardHandle>());
  const stickyBarRef = useRef<HTMLDivElement>(null);
  // True while the bar is stuck to the top of the window, so its bottom border only shows over scrolling content.
  const [isBarStuck, setIsBarStuck] = useState(false);

  // The sticky bar covers the top of the window. Page scroll padding as tall as the bar (plus a gap) makes the browser
  // keep focused cards and #hash targets below it instead of under it (WCAG 2.4.11). Measured, because the bar grows
  // when it wraps or shows the "None of the selected images…" hint. Runs before the #hash scroll below.
  useEffect(() => {
    const bar = stickyBarRef.current;
    if (!bar) return;
    const root = document.documentElement;
    const update = () => {
      root.style.scrollPaddingTop = `${bar.offsetHeight + 16}px`;
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(bar);
    return () => {
      observer.disconnect();
      // The padding is for this page only, so other pages scroll as normal.
      root.style.scrollPaddingTop = "";
    };
  }, []);

  // The bar is stuck when its top has reached the window's top (sticky top-0). Checked on scroll, and on resize because
  // a narrower window moves the bar.
  useEffect(() => {
    const bar = stickyBarRef.current;
    if (!bar) return;
    const update = () => setIsBarStuck(bar.getBoundingClientRect().top <= 0);
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  // The groups stream in after the page's skeleton, so the browser's own jump to the #hash can come before the group
  // exists. Scroll once they are here. A hash that matches no group (e.g. its images were approved) does nothing.
  useEffect(() => {
    // Not decoded: group ids are "group-{uuid}" and need no decoding, and decoding a malformed hash like "#%" throws.
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, []);

  // Spaces around the text are ignored, so a field with only spaces shows every product.
  const searchText = search.trim();
  const normalizedSearch = searchText.toLowerCase();
  const isGroupVisible = (group: ApprovalGroup) =>
    (group.productTitle ?? DELETED_PRODUCT_TITLE).toLowerCase().includes(normalizedSearch);
  // Awaiting approval until its card uploads or rejects it, so the counts below go down as soon as that happens.
  const isAwaitingApproval = (item: ApprovalItem) =>
    changes[item.key] !== "uploaded" && changes[item.key] !== "rejected";
  const isSelectable = (item: ApprovalItem) =>
    !(item.kind === "image" && item.image.uploading) && isAwaitingApproval(item);
  // The card's latest change wins over the state the page loaded with: Generate again or Undo makes a draft of it.
  const isUploadFailed = (image: ApprovalImage) =>
    changes[image.id] === undefined ? image.uploadFailed : changes[image.id] === "uploadFailed";
  // The card does not approve an image it cannot show, the same as its own Approve button.
  const hasPreview = (image: ApprovalImage) => previews[image.id] ?? image.generatedUrl !== null;
  // An alt text card checks its own text when the bulk run reaches it, and skips an empty one.
  const canBulkApprove = (item: ApprovalItem) =>
    item.kind === "altText" || (!isUploadFailed(item.image) && hasPreview(item.image));

  const awaitingByGroup = new Map(groups.map((group) => [group.productId, itemsOf(group).filter(isAwaitingApproval)]));
  const description = awaitingApprovalText([...awaitingByGroup.values()], explanation);

  const hasMatches = groups.some(isGroupVisible);
  // Only images the user can see count, so a search never makes the buttons act on hidden images.
  const visibleSelectable = groups.filter(isGroupVisible).flatMap((group) => itemsOf(group).filter(isSelectable));
  const selected = visibleSelectable.filter((item) => selectedIds.has(item.key));
  const isNothingSelected = selected.length === 0;
  // Approve selected skips failed uploads (they need Retry upload) and images without a preview (they need Generate
  // again), so its count leaves them out. Both can still be rejected.
  const toApprove = selected.filter(canBulkApprove);

  function setSelected(items: ApprovalItem[], checked: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);
      for (const item of items) {
        if (checked) next.add(item.key);
        else next.delete(item.key);
      }
      return next;
    });
  }

  async function runBulk(kind: BulkKind) {
    const ids = (kind === "approve" ? toApprove : selected).map((item) => item.key);
    // The image (or alt text) each card shows when the user clicks. If Generate again replaces it while the card waits in the queue,
    // the card skips, because nobody has seen the new image yet.
    const expectedPaths = new Map(ids.map((id) => [id, cardHandles.current.get(id)?.path]));
    setRunningBulk(kind);
    setBulkSummary("");
    const outcomes: BulkOutcome[] = [];
    let next = 0;
    async function worker() {
      while (next < ids.length) {
        const id = ids[next++];
        const handle = cardHandles.current.get(id);
        const expectedPath = expectedPaths.get(id);
        // Checked against undefined, not truthiness: an alt text card's snapshot is its text, which may be empty.
        outcomes.push(handle && expectedPath !== undefined ? await handle[kind](expectedPath) : "skipped");
      }
    }
    await Promise.all(Array.from({ length: Math.min(BULK_CONCURRENCY, ids.length) }, worker));
    setRunningBulk(null);
    setSelectedIds(new Set());
    setBulkSummary(summarize(kind, outcomes));
  }

  const noneSelectedProps = isNothingSelected ? { "aria-describedby": NOTHING_SELECTED_ID } : {};
  const approveDisabledProps = isNothingSelected
    ? noneSelectedProps
    : toApprove.length === 0
      ? { "aria-describedby": NOTHING_TO_APPROVE_ID }
      : {};

  return (
    <>
      <PageHeader title={title} description={description} />
      {/* Announces what Approve selected or Reject selected did; each card shows its own result too. */}
      <p role="status" className={bulkSummary ? "typography-body-sm text-primary dark:text-zinc-100" : "sr-only"}>
        {bulkSummary}
      </p>

      <div className="flex flex-col gap-8">
        {/* Search comes before the selection bar, so on phones it is the first thing under the header. */}
        <SearchField
          id="approval-search"
          label="Search products"
          value={search}
          onChange={setSearch}
          className="w-full sm:w-80"
        />

        {/* Sticks to the top while scrolling, so Select all and the bulk buttons stay in reach on a long list.
            It is inside the same box as the groups, because sticky only holds while its parent is on screen.
            The negative margin and matching padding stretch the background to main's edges, so cards
            scrolling underneath do not show at the sides. The border is always there but transparent until the bar
            is stuck, so showing it does not move anything by 1px. */}
        <div
          ref={stickyBarRef}
          className={[
            "sticky top-0 z-10 -mx-4 -my-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b bg-background px-4 py-3 md:-mx-10 md:px-10",
            isBarStuck ? "border-default dark:border-white/15" : "border-transparent",
          ].join(" ")}
        >
          <label className="flex cursor-pointer items-center gap-2.5 typography-body-sm text-primary dark:text-zinc-100">
            <Checkbox
              checked={!isNothingSelected && selected.length === visibleSelectable.length}
              indeterminate={!isNothingSelected && selected.length < visibleSelectable.length}
              onCheckedChange={(checked) => setSelected(visibleSelectable, checked)}
              disabled={visibleSelectable.length === 0 || runningBulk !== null}
            />
            Select all
          </label>
          <div className="flex flex-col gap-2 sm:items-end">
            <div className="flex flex-wrap gap-3">
              {/* "selected" is hidden on phones so both buttons fit on one row; screen readers still hear it. */}
              <Button
                variant="secondary"
                onClick={() => runBulk("reject")}
                disabled={isNothingSelected || runningBulk !== null}
                {...noneSelectedProps}
              >
                {runningBulk === "reject" ? (
                  "Rejecting…"
                ) : (
                  <>
                    Reject<span className="max-sm:sr-only"> selected</span> ({selected.length})
                  </>
                )}
              </Button>
              <Button
                onClick={() => runBulk("approve")}
                disabled={toApprove.length === 0 || runningBulk !== null}
                {...approveDisabledProps}
              >
                {runningBulk === "approve" ? (
                  "Approving…"
                ) : (
                  <>
                    Approve<span className="max-sm:sr-only"> selected</span> ({toApprove.length})
                  </>
                )}
              </Button>
            </div>
            {isNothingSelected && (
              <p id={NOTHING_SELECTED_ID} className="sr-only">
                Select images or alt texts to approve or reject several at once.
              </p>
            )}
            {!isNothingSelected && toApprove.length === 0 && (
              <p id={NOTHING_TO_APPROVE_ID} className="max-w-sm typography-body-sm text-secondary dark:text-zinc-400">
                None of the selected images can be approved here. Use Retry upload or Generate again on their card.
              </p>
            )}
          </div>
        </div>

        {groups.map((group) => {
          const selectable = itemsOf(group).filter(isSelectable);
          const selectedCount = selectable.filter((item) => selectedIds.has(item.key)).length;
          return (
            // Hidden instead of removed when the search does not match, so each card keeps its state and result.
            <ProductGroup
              key={group.productId}
              group={group}
              awaitingApproval={awaitingByGroup.get(group.productId) ?? []}
              hidden={!isGroupVisible(group)}
              groupCheckbox={{
                checked: selectedCount > 0 && selectedCount === selectable.length,
                indeterminate: selectedCount > 0 && selectedCount < selectable.length,
                onCheckedChange: (checked) => setSelected(selectable, checked),
                disabled: selectable.length === 0 || runningBulk !== null,
              }}
              renderCard={(item, productTitle) => {
                const ref = (handle: ApprovalCardHandle | null) => {
                  if (handle) cardHandles.current.set(item.key, handle);
                  else cardHandles.current.delete(item.key);
                };
                const onChange = (change: ApprovalChange) =>
                  setChanges((current) => ({ ...current, [item.key]: change }));
                const selection = {
                  checked: selectedIds.has(item.key) && isSelectable(item),
                  onCheckedChange: (checked: boolean) => setSelected([item], checked),
                  disabled: !isSelectable(item) || runningBulk !== null,
                };
                if (item.kind === "altText") {
                  return (
                    <AltTextApprovalCard
                      ref={ref}
                      suggestionId={item.altText.id}
                      text={item.altText.text}
                      revision={item.altText.revision}
                      imageUrl={item.altText.imageUrl}
                      imageLabel={item.altText.imageLabel}
                      productTitle={productTitle}
                      showProductTitle={false}
                      headingLevel="h3"
                      onChange={onChange}
                      selection={selection}
                    />
                  );
                }
                const { image } = item;
                return (
                  <ApprovalCard
                    ref={ref}
                    imageId={image.id}
                    uploading={image.uploading}
                    uploadFailed={image.uploadFailed}
                    onChange={onChange}
                    onPreviewChange={(hasPreview) => setPreviews((current) => ({ ...current, [image.id]: hasPreview }))}
                    typeLabel={image.typeLabel}
                    toneOfVoice={image.toneOfVoice}
                    isUpscale={image.isUpscale}
                    headingLevel="h3"
                    productTitle={productTitle}
                    showProductTitle={false}
                    originalUrl={image.originalUrl}
                    originalCrop={image.originalCrop}
                    generatedUrl={image.generatedUrl}
                    storagePath={image.storagePath}
                    generatedAt={image.generatedAt}
                    size={image.size}
                    selection={selection}
                  />
                );
              }}
            />
          );
        })}

        {/* Always in the page, so screen readers hear when a search hides every product. Only visible then. */}
        <p
          role="status"
          className={hasMatches ? "sr-only" : "typography-body wrap-anywhere text-secondary dark:text-zinc-400"}
        >
          {hasMatches ? "" : `No products match “${searchText}”.`}
        </p>
      </div>
    </>
  );
}

function ProductGroup({
  group,
  awaitingApproval,
  hidden,
  groupCheckbox,
  renderCard,
}: {
  group: ApprovalGroup;
  /** The group's cards that are not uploaded or rejected yet. */
  awaitingApproval: ApprovalItem[];
  hidden: boolean;
  groupCheckbox: {
    checked: boolean;
    indeterminate: boolean;
    onCheckedChange: (checked: boolean) => void;
    disabled: boolean;
  };
  renderCard: (item: ApprovalItem, productTitle: string | null) => ReactNode;
}) {
  const title = group.productTitle ?? DELETED_PRODUCT_TITLE;
  const countText = awaitingApproval.length === 0 ? "All handled" : awaitingCounts(awaitingApproval).join(" · ");
  const groupId = approvalGroupId(group.productId);
  const headingId = `${groupId}-heading`;

  return (
    <section
      id={groupId}
      aria-labelledby={headingId}
      hidden={hidden}
      className="flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Checkbox {...groupCheckbox} aria-label={`Select all images of ${title}`} />
        <h2 id={headingId} className="typography-heading-section text-primary dark:text-zinc-100">
          {title}
        </h2>
        <p className="typography-body-sm text-secondary dark:text-zinc-400">
          {countText}
        </p>
        {/* Decorative line from Figma that fills the space between the count and the link. */}
        <span aria-hidden="true" className="hidden flex-1 border-t border-default sm:block dark:border-white/15" />
        {group.productHref && (
          <Link
            href={group.productHref}
            className="ml-auto rounded-sm typography-body-sm text-secondary hover:text-primary hover:underline focus-ring dark:text-zinc-400 dark:hover:text-zinc-100 sm:ml-0"
          >
            Open product<span className="sr-only">: {title}</span> <span aria-hidden="true">→</span>
          </Link>
        )}
      </div>
      <ul className="flex flex-col gap-4">
        {itemsOf(group).map((item) => (
          <li key={item.key}>{renderCard(item, group.productTitle)}</li>
        ))}
      </ul>
    </section>
  );
}

function countText(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** "2 images" and "1 alt text", leaving out a kind with none. */
function awaitingCounts(items: ApprovalItem[]): string[] {
  const images = items.filter((item) => item.kind === "image").length;
  const altTexts = items.length - images;
  return [
    ...(images > 0 ? [countText(images, "image", "images")] : []),
    ...(altTexts > 0 ? [countText(altTexts, "alt text", "alt texts")] : []),
  ];
}

/** The header text, e.g. "2 images and 1 alt text for 2 products are waiting." followed by `explanation`. */
function awaitingApprovalText(awaitingByGroup: ApprovalItem[][], explanation: string): string {
  const awaiting = awaitingByGroup.flat();
  if (awaiting.length === 0) return `Nothing else is waiting. ${explanation}`;
  const products = awaitingByGroup.filter((items) => items.length > 0).length;
  const verb = awaiting.length === 1 ? "is" : "are";
  return `${awaitingCounts(awaiting).join(" and ")} for ${countText(products, "product", "products")} ${verb} waiting. ${explanation}`;
}

/** One sentence about a bulk run, e.g. "2 approved. 1 could not be approved." Cards can be images or alt texts. */
function summarize(kind: BulkKind, outcomes: BulkOutcome[]): string {
  const verb = kind === "approve" ? "approved" : "rejected";
  const done = outcomes.filter((outcome) => outcome === "done").length;
  const failed = outcomes.filter((outcome) => outcome === "failed").length;
  const skipped = outcomes.filter((outcome) => outcome === "skipped").length;
  const parts = [`${done} ${verb}.`];
  if (failed > 0) parts.push(`${failed} could not be ${verb}; see the card${failed === 1 ? "" : "s"} below.`);
  if (skipped > 0) parts.push(`${skipped} skipped, because ${skipped === 1 ? "its" : "their"} state does not allow it.`);
  return parts.join(" ");
}
