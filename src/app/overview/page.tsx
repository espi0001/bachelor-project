/**
 * Overview of the shop's product images.
 */

import { Suspense } from "react";
import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { countAwaitingApproval } from "@/lib/awaiting-approval";
import { sql } from "@/lib/db";
import { ShopifyAuthError } from "@/lib/shopify/client";
import { getProducts, type Product } from "@/lib/shopify/products";
import { ProductCard } from "@/components/product-list/product-card";
import { imageIssues, type ImageIssue } from "@/lib/image-requirements";
import { compareNames, toSortableProduct } from "@/components/product-list/product-sort";
import { IssueList } from "./issue-list";
import { StatCard } from "./stat-card";

export const metadata = {
  title: "Overview",
};

export default function OverviewPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Overview"
        description="Each product image is checked against published requirements."
        action={
          <div className="flex flex-wrap gap-2">
            <p id="sync-unavailable" className="sr-only">
              Shop sync is not built yet.
            </p>
            <Button variant="secondary" disabled aria-describedby="sync-unavailable">
              Sync with shop
            </Button>
            <ButtonLink href="#issues">Review issues</ButtonLink>
          </div>
        }
      />
      <Suspense fallback={<p className="text-secondary">Loading overview…</p>}>
        <OverviewContent />
      </Suspense>
    </div>
  );
}

async function OverviewContent() {
  await auth.protect();

  const { orgId } = await auth();
  if (!orgId) {
    return <p className="text-secondary">Select an organization first.</p>;
  }

  const [store] = await sql<{ shopify_domain: string }[]>`
    SELECT shopify_domain FROM store WHERE auth_org_id = ${orgId} LIMIT 1
  `;
  if (!store) {
    return (
      <p className="text-secondary">
        No store connected.{" "}
        <Link href="/connect-store" className="underline">
          Connect a store
        </Link>
        .
      </p>
    );
  }

  let products: Product[];
  let awaitingApproval: number;
  try {
    [products, awaitingApproval] = await Promise.all([
      getProducts(store.shopify_domain),
      countAwaitingApproval(orgId),
    ]);
  } catch (error) {
    if (!(error instanceof ShopifyAuthError)) throw error;
    return (
      <p className="text-secondary">
        Shopify no longer accepts the connection to {store.shopify_domain}. The app may have been uninstalled.{" "}
        <Link href="/connect-store?reconnect=1" className="underline">
          Reconnect the store
        </Link>
        .
      </p>
    );
  }

  const reviewed = products.map((product) => ({
    product,
    issues: imageIssues(product.images, { mediaHasNextPage: product.mediaHasNextPage }),
  }));
  const failing = reviewed.filter((row) => row.issues.some((issue) => issue.severity === "error"));
  const attention = reviewed.filter((row) => row.issues.some((issue) => issue.severity === "attention"));
  // Errors first, then by name.
  const withIssues = reviewed
    .filter((row) => row.issues.length > 0)
    .sort((a, b) => issueRank(a.issues) - issueRank(b.issues) || compareNames(a.product.title, b.product.title));

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total products" value={String(products.length)} detail="Fetched from the shop" />
        <StatCard
          label="Does not meet requirements"
          value={String(failing.length)}
          detail="Fails an image requirement"
        />
        <StatCard label="Needs attention" value={String(attention.length)} detail="Does not disapprove the product" />
        <StatCard
          label="Awaiting approval"
          value={String(awaitingApproval)}
          detail="Generated images on the Approval page"
        />
      </div>
      <IssueList
        products={withIssues.map(({ product, issues }) => ({
          ...toSortableProduct(product, issues),
          status: product.status,
          card: <ProductCard key={product.id} product={product} issues={issues} />,
        }))}
      />
    </div>
  );
}

function issueRank(issues: ImageIssue[]): number {
  return issues.some((issue) => issue.severity === "error") ? 0 : 1;
}
