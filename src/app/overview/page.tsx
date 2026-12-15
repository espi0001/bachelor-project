/**
 * Overview of the organization's product images: every product from Instant with the issues its last image check
 * found, search, filters and column sorting, "Sync with Instant" to check new and changed products, the optional local
 * AI overlay check, how many generated images are awaiting approval, and a notice when Instant has no shop for it.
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
import { isOllamaConfigured, type OverlayResult } from "@/lib/ollama/client";
import { getStoredOverlayChecks, overlayIssues } from "@/lib/ollama/stored-checks";
import type { Product, ProductImage } from "@/lib/product";
import { OverlayCheckBar } from "./overlay-check-bar";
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

/** Where a product's main image is in the overlay check. Null for a product without a synced main image. */
function overlayState(
  mainImageId: string | undefined,
  overlay: OverlayResult | undefined,
): "unchecked" | "found" | "clear" | null {
  if (!mainImageId) return null;
  if (!overlay) return "unchecked";
  return overlayIssues(overlay).length > 0 ? "found" : "clear";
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

  const overlayCheckEnabled = isOllamaConfigured();
  const [stored, latestSync, latestFinishedSync, overlays] = await Promise.all([
    getStoredImageChecks(orgId),
    getLatestSync(orgId),
    getLatestFinishedSync(orgId),
    overlayCheckEnabled ? getStoredOverlayChecks(orgId) : null,
  ]);
  const needs = await productsNeedingCheck(products, stored);
  const hasShop = await hasShopPromise;

  const reviewed = products.map((summary) => {
    const check = stored.get(summary.id);
    const { images, issues: ruleIssues } = imagesFor(
      summary,
      check ? storedImagesForRules(check, summary.thumbnailUrl) : null,
    );
    // The overlay check answers per image, so only the main image of the last sync counts.
    const mainImageId = check?.images[0]?.id;
    const overlay = mainImageId ? overlays?.get(mainImageId) : undefined;
    const issues = [...ruleIssues, ...overlayIssues(overlay)];
    const product: Product = {
      id: summary.id,
      title: summary.title,
      handle: "",
      status: summary.status,
      categoryId: null,
      images,
      mediaHasNextPage: false,
    };
    return {
      product,
      issues,
      checkNeed: needs.get(summary.id),
      imageCount: summary.imageCount,
      overlayState: overlayState(mainImageId, overlay),
    };
  });

  const hasSeverity = (issues: ImageIssue[], severity: ImageIssue["severity"]) =>
    issues.some((issue) => issue.severity === severity);
  const failing = reviewed.filter((row) => hasSeverity(row.issues, "error")).length;
  const attention = reviewed.filter((row) => hasSeverity(row.issues, "attention")).length;
  const notChecked = reviewed.filter((row) => row.checkNeed === "not-checked").length;
  const changed = reviewed.filter((row) => row.checkNeed === "images-changed").length;
  const overlayUnchecked = reviewed.filter((row) => row.overlayState === "unchecked").length;
  const overlayFound = reviewed.filter((row) => row.overlayState === "found").length;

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
      {overlayCheckEnabled && <OverlayCheckBar uncheckedCount={overlayUnchecked} foundCount={overlayFound} />}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total products" value={String(products.length)} />
        <StatCard
          label="Does not meet requirements"
          value={String(failing)}
          status={failing > 0 ? "error" : undefined}
        />
        <StatCard
          label="Needs attention"
          value={String(attention)}
          status={attention > 0 ? "warning" : undefined}
        />
        <StatCard
          label="Awaiting approval"
          value={String(awaitingApproval)}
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
