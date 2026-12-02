/** One product in the product list, linking to its page: a card (Figma 497:2409) that becomes a row from 547px up (Figma 497:1983). */

import type { ReactNode } from "react";
import Link from "next/link";
import { issueLabel, type ImageIssue } from "@/app/overview/image-requirements";
import { ProductThumbnail } from "@/components/product-thumbnail";
import { Badge } from "@/components/ui/badge";
import { getButtonClassName } from "@/components/ui/button-styles";
import { productUrlId, type Product } from "@/lib/shopify/products";
import { hasUnknownSize, imageStatus } from "./image-status";
import { PRODUCT_COLUMNS } from "./product-list-header";

type ProductCardProps = {
  product: Product;
  issues: ImageIssue[];
};

export function ProductCard({ product, issues }: ProductCardProps) {
  // Without a size the image could not be checked, so the list says so instead of claiming it passed.
  const issue = issueLabel(issues) || (hasUnknownSize(product.images) ? "Image size unknown" : "");
  const status = imageStatus(issues, product.images);

  return (
    <li>
      {/* The row's focus ring goes inside, because the rows have no space between them. */}
      <Link
        href={`/products/${productUrlId(product.id)}`}
        className={`flex items-start gap-3 border-default bg-surface focus-ring max-rows:rounded-lg max-rows:border max-rows:p-3 max-rows:hover:border-zinc-400 rows:border-t rows:py-3 rows:hover:bg-zinc-50 rows:focus-visible:-outline-offset-2 dark:border-white/15 dark:bg-zinc-950 dark:max-rows:hover:border-white/30 dark:rows:hover:bg-zinc-900 ${PRODUCT_COLUMNS}`}
      >
        <div className="flex min-w-0 flex-1 items-start gap-3 rows:max-xl:contents xl:items-center xl:gap-2.5">
          {/* Decorative here, because the link already has the product name. */}
          <div className={`shrink-0 ${issue ? "rows:max-xl:row-span-2 rows:max-xl:self-start" : ""}`}>
            <ProductThumbnail product={product} alt="" />
          </div>
          <div className="flex flex-col gap-1 wrap-anywhere">
            <p className="typography-label text-primary dark:text-zinc-100">{product.title}</p>
            <p className="typography-body-sm text-secondary rows:hidden dark:text-zinc-400">
              {issue || "Meets all requirements"}
            </p>
            {/* Google is the only channel, so the Meta badge in Figma is left out. */}
            <div className="rows:hidden">
              {/* Badge text does not wrap by default, but a long status must not run past the card on a 320px screen. */}
              <Badge variant={status.variant}>
                <span className="whitespace-normal">Google · {status.label}</span>
              </Badge>
            </div>
          </div>
        </div>
        <dl className="hidden rows:contents">
          <RowDetail label="Status" value={<Badge variant={status.variant}>{status.label}</Badge>} />
          <RowDetail label="Images" value={product.images.length} className="max-lg:hidden" />
          {/* Compact rows show the issue on its own line, and nothing there when there is none. */}
          <RowDetail
            label="Issue"
            value={issue || "–"}
            className={`rows:max-xl:col-start-2 rows:max-xl:-col-end-1 rows:max-xl:row-start-2 ${issue ? "" : "max-xl:hidden"}`}
          />
        </dl>
        {/* Looks like a button, but the whole row is already the link. */}
        <span aria-hidden="true" className="hidden lg:col-start-5 lg:row-start-1 lg:flex lg:justify-end">
          <span className={getButtonClassName({ variant: "secondary", isIconOnly: false })}>Open</span>
        </span>
        {/* A text layer in Figma, not an icon. Its 20/26 size has no typography utility. */}
        <span
          aria-hidden="true"
          className="shrink-0 text-xl/6.5 font-semibold text-muted rows:max-lg:col-start-4 rows:max-lg:row-start-1 lg:hidden dark:text-zinc-500"
        >
          ›
        </span>
      </Link>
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
