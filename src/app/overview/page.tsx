/**
 * Overview of the organization's product images: every product from Instant with the issues its last image check
 * found, search, filters and column sorting, "Sync with Instant" to check new and changed products, how many
 * generated images are awaiting approval, and a notice when Instant has no shop for the organization.
 */

import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { PageHeader } from "@/components/page-header";
import { ProductCard } from "@/components/product-list/product-card";
import { toSortableProduct } from "@/components/product-list/product-sort";
import { countAwaitingApproval } from "@/lib/awaiting-approval";
import { imageIssues, type ImageIssue } from "@/lib/image-requirements";
import { InstantApiError } from "@/lib/instant/client";
import { getShopConnection } from "@/lib/instant/connections";
import {
  getLatestFinishedSync,
  getLatestSync,
  getStoredImageChecks,
  productsNeedingCheck,
  storedImagesForRules,
} from "@/lib/instant/image-check";
import { listInstantProducts, type InstantProductSummary } from "@/lib/instant/products";
import type { Product, ProductImage } from "@/lib/product";
import { OverviewSkeleton } from "./overview-skeleton";
import { SearchableProductTable } from "./searchable-product-table";
import { StatCard } from "./stat-card";
import { SyncBar } from "./sync-bar";

export const metadata = {
  title: "Overview",
};

// Vercel runs in UTC, so the time zone is set here to show the time the shop sees.
const LAST_CHECKED_FORMAT = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Copenhagen",
});

export default function OverviewPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Overview" description="Each product image is checked against published requirements." />
      <Suspense fallback={<OverviewSkeleton />}>
        <OverviewContent />
      </Suspense>
    </div>
  );
}

/**
 * The images the rules check for one product. A checked product uses its stored check. A product not checked yet
 * only has its main image from the list, without a size, so it gets no issues except "no image", which the list can tell.
 */
function imagesFor(product: InstantProductSummary, stored: ReturnType<typeof storedImagesForRules> | null) {
  if (stored) return { images: stored, issues: imageIssues(stored) };
  const mainImage: ProductImage[] = product.thumbnailUrl
    ? [{ id: `${product.id}-main`, url: product.thumbnailUrl, altText: null, width: null, height: null, fileSize: null, imageType: null }]
    : [];
  return { images: mainImage, issues: product.imageCount === 0 ? imageIssues([]) : [] };
}

/**
 * Whether Instant has a shop connected to the organization. True when the request fails, so a hiccup in this one
 * request never claims the shop is missing. Never throws: the page may return early without waiting for it.
 */
async function hasShopInInstant(): Promise<boolean> {
  try {
    return (await getShopConnection()) !== null;
  } catch (e) {
    console.error("Reading the shop connection from Instant failed:", e);
    return true;
  }
}

async function OverviewContent() {
  await auth.protect();

  // Instant reads the organization from the session token; the stored checks are filtered by it.
  const { orgId } = await auth();
  if (!orgId) {
    return <p className="text-secondary">Select an organization first.</p>;
  }

  // Started first, so it runs at the same time as the product list and adds no wait.
  const hasShopPromise = hasShopInInstant();
  let products: InstantProductSummary[];
  let awaitingApproval: number;
  try {
    [products, awaitingApproval] = await Promise.all([listInstantProducts(), countAwaitingApproval(orgId)]);
  } catch (e) {
    if (!(e instanceof InstantApiError)) throw e;
    console.error(e);
    return (
      <p role="alert" className="text-secondary">
        Instant did not return the products (status {e.status}). Try again in a moment.
      </p>
    );
  }

  const [stored, latestSync, latestFinishedSync] = await Promise.all([
    getStoredImageChecks(orgId),
    getLatestSync(orgId),
    getLatestFinishedSync(orgId),
  ]);
  const needs = await productsNeedingCheck(products, stored);
  const hasShop = await hasShopPromise;

  const reviewed = products.map((summary) => {
    const check = stored.get(summary.id);
    const { images, issues } = imagesFor(summary, check ? storedImagesForRules(check, summary.thumbnailUrl) : null);
    const product: Product = {
      id: summary.id,
      title: summary.title,
      handle: "",
      status: summary.status,
      categoryId: null,
      images,
      mediaHasNextPage: false,
    };
    return { product, issues, checkNeed: needs.get(summary.id), imageCount: summary.imageCount };
  });

  const hasSeverity = (issues: ImageIssue[], severity: ImageIssue["severity"]) =>
    issues.some((issue) => issue.severity === severity);
  const failing = reviewed.filter((row) => hasSeverity(row.issues, "error")).length;
  const attention = reviewed.filter((row) => hasSeverity(row.issues, "attention")).length;
  const notChecked = reviewed.filter((row) => row.checkNeed === "not-checked").length;
  const changed = reviewed.filter((row) => row.checkNeed === "images-changed").length;

  return (
    <div className="flex flex-col gap-6">
      {!hasShop && (
        <p
          role="status"
          className="rounded-lg border border-default bg-surface p-4 typography-body text-primary dark:border-white/15 dark:bg-zinc-950 dark:text-zinc-100"
        >
          No shop is connected to this organization in Instant. Connect the shop in Instant to bring its products here.
        </p>
      )}
      <SyncBar
        lastChecked={latestFinishedSync?.finishedAt ? LAST_CHECKED_FORMAT.format(latestFinishedSync.finishedAt) : null}
        newCount={notChecked}
        changedCount={changed}
        isLastSyncUnfinished={latestSync !== null && latestSync.finishedAt === null}
      />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total products" value={String(products.length)} detail="From Instant" />
        <StatCard
          label="Does not meet requirements"
          value={String(failing)}
          detail="Fails an image requirement"
          status={failing > 0 ? "error" : undefined}
        />
        <StatCard
          label="Needs attention"
          value={String(attention)}
          detail="Does not disapprove the product"
          status={attention > 0 ? "warning" : undefined}
        />
        <StatCard
          label="Awaiting approval"
          value={String(awaitingApproval)}
          detail="Generated images on the Approval page"
        />
      </div>
      <SearchableProductTable
        products={reviewed.map(({ product, issues, checkNeed, imageCount }) => ({
          ...toSortableProduct(product, issues),
          // An unchecked product only has its thumbnail in `images`, so the count comes from Instant's list.
          imageCount,
          status: product.status,
          issues,
          card: (
            <ProductCard
              key={product.id}
              product={product}
              issues={issues}
              checkNeed={checkNeed}
              imageCount={imageCount}
            />
          ),
        }))}
      />
    </div>
  );
}
