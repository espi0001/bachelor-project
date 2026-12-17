/** One product in the product list, linking to its page: a card (Figma 497:2409) that becomes a row from 547px up (Figma 522:2389). */

import type { ReactNode } from "react";
import Link from "next/link";
import { imagesWithIssues, type ImageIssue } from "@/lib/image-requirements";
import { ProductThumbnail } from "@/components/product-thumbnail";
import { Badge } from "@/components/ui/badge";
import { getButtonClassName } from "@/components/ui/button-styles";
import type { CheckNeed } from "@/lib/instant/image-check";
import type { Product } from "@/lib/product";
import { productHref } from "@/lib/product-url";
import { imageStatus, issueLines } from "@/components/image-issues/image-status";
import { IssueSummary } from "@/components/image-issues/issue-summary";
import { PRODUCT_COLUMNS } from "./product-list-header";

type ProductCardProps = {
  product: Product;
  issues: ImageIssue[];
  /**
   * Set when the stored image check is missing or out of date. "not-checked": the issues are unknown, so the card
   * says so instead of "OK". "images-changed": the issues are from the last check and may no longer be right.
   */
  checkNeed?: CheckNeed;
  /** How many images the product has, when `product.images` holds only the main image (a product not checked yet). */
  imageCount?: number;
};

const NOT_CHECKED_STATUS = { variant: "warning", label: "Not checked yet" } as const;
const IMAGES_CHANGED_NOTE = "Images changed since last check";

export function ProductCard({ product, issues, checkNeed, imageCount = product.images.length }: ProductCardProps) {
  const isNotChecked = checkNeed === "not-checked";
  const lines = isNotChecked ? issues : issueLines(issues, product.images);
  const hasIssue = lines.length > 0;
  const status = isNotChecked && !hasIssue ? NOT_CHECKED_STATUS : imageStatus(issues, product.images);
  const badImages = isNotChecked ? 0 : imagesWithIssues(product.images);

  return (
    // The link on the name covers the whole card with its ::after, so "+N more" can sit on top as its own control.
    // A control inside a link is not allowed.
    <li
      className={`relative flex items-start gap-3 border-default bg-surface max-rows:rounded-lg max-rows:border max-rows:p-3 max-rows:hover:border-zinc-400 rows:border-t rows:py-3 rows:hover:bg-zinc-50 dark:border-white/15 dark:bg-zinc-950 dark:max-rows:hover:border-white/30 dark:rows:hover:bg-zinc-900 ${PRODUCT_COLUMNS}`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3 rows:max-xl:contents xl:items-center xl:gap-2.5">
        {/* Decorative here, because the link already has the product name. */}
        <div className={`shrink-0 ${hasIssue ? "rows:max-xl:row-span-2 rows:max-xl:self-start" : ""}`}>
          <ProductThumbnail product={product} alt="" />
        </div>
        <div className="flex min-w-0 flex-col gap-1 wrap-anywhere">
          {/* The focus ring is drawn on the ::after, so it goes around the whole card. Rows have no space between
              them, so there it goes inside. */}
          <Link
            href={productHref(product.id, product.title)}
            className="typography-label text-primary outline-none after:absolute after:inset-0 after:rounded-lg after:outline-instant-blue focus-visible:after:outline-2 focus-visible:after:outline-offset-2 rows:after:rounded-none rows:focus-visible:after:-outline-offset-2 dark:text-zinc-100 dark:after:outline-blue-400"
          >
            {product.title}
          </Link>
          <div className="rows:hidden">
            {hasIssue ? (
              <IssueSummary issues={lines} />
            ) : (
              <p className="typography-body-sm text-secondary dark:text-zinc-400">
                {isNotChecked ? "Not checked yet" : "Meets all requirements"}
              </p>
            )}
            {checkNeed === "images-changed" && (
              <p className="typography-body-sm text-secondary dark:text-zinc-400">{IMAGES_CHANGED_NOTE}</p>
            )}
          </div>
          {/* Google is the only channel, so the badge does not name it and the Meta badge in Figma is left out. */}
          <div className="rows:hidden">
            {/* Badge text does not wrap by default, but a long status must not run past the card on a 320px screen. */}
            <Badge variant={status.variant}>
              <span className="whitespace-normal">{status.label}</span>
            </Badge>
          </div>
        </div>
      </div>
      <dl className="hidden rows:contents">
        <RowDetail
          label="Images"
          className="hidden lg:block lg:max-xl:col-start-3 lg:max-xl:row-start-1"
          value={
            <>
              {imageCount}
              {badImages > 0 && (
                // Figma's text is 14/24; caption-sm is 14/20, so the line height is set here.
                <span className="block typography-caption-sm leading-6 text-error dark:text-red-400">
                  {badImages} with issues
                </span>
              )}
            </>
          }
        />
        <RowDetail
          label="Image status"
          className="rows:max-lg:col-start-3 rows:max-xl:row-start-1 lg:max-xl:col-start-4"
          value={
            <>
              <Badge variant={status.variant}>{status.label}</Badge>
              {checkNeed === "images-changed" && (
                <span className="mt-1 block typography-caption-sm text-secondary dark:text-zinc-400">
                  {IMAGES_CHANGED_NOTE}
                </span>
              )}
            </>
          }
        />
        {/* Compact rows show the issues on their own line, and nothing there when there are none. */}
        <RowDetail
          label="Issues"
          className={`rows:max-xl:col-start-2 rows:max-xl:-col-end-1 rows:max-xl:row-start-2 ${hasIssue ? "" : "max-xl:hidden"}`}
          value={hasIssue ? <IssueSummary issues={lines} /> : "–"}
        />
      </dl>
      {/* Looks like a button, but the whole row is already the link. */}
      <span aria-hidden="true" className="hidden lg:flex lg:justify-end lg:max-xl:col-start-5 lg:max-xl:row-start-1">
        <span className={getButtonClassName({ variant: "secondary", isIconOnly: false })}>Open</span>
      </span>
      {/* A text layer in Figma, not an icon. Its 20/26 size has no typography utility. */}
      <span
        aria-hidden="true"
        className="shrink-0 text-xl/6.5 font-semibold text-muted rows:max-lg:col-start-4 rows:max-lg:row-start-1 lg:hidden dark:text-zinc-500"
      >
        ›
      </span>
    </li>
  );
}

type RowDetailProps = {
  label: string;
  value: ReactNode;
  className?: string;
};

function RowDetail({ label, value, className = "" }: RowDetailProps) {
  return (
    <div className={`min-w-0 wrap-anywhere ${className}`}>
      <dt className="sr-only">{label}</dt>
      <dd className="typography-body text-primary dark:text-zinc-100">{value}</dd>
    </div>
  );
}
