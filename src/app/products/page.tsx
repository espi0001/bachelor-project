/**
 * Products page: shows the products from the Shopify store connected to the active org as a list with search and filters.
 */

import { Suspense } from "react";
import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { ConnectStorePrompt } from "@/components/connect-store-prompt";
import { imageIssues } from "@/lib/image-requirements";
import { getStoreForOrg } from "@/lib/store";
import { ShopifyAuthError } from "@/lib/shopify/client";
import { getProducts } from "@/lib/shopify/products";
import { ProductCard } from "@/components/product-list/product-card";
import { toSortableProduct } from "@/components/product-list/product-sort";
import { SearchableProductTable } from "./searchable-product-table";

export const metadata = {
  title: "Products",
};

export default function ProductsPage() {
  return (
    <div>
      <h1 className="mb-6 text-2xl font-semibold">Products from Shopify</h1>
      <Suspense fallback={<p className="text-zinc-500">Loading products…</p>}>
        <ProductList />
      </Suspense>
    </div>
  );
}

async function ProductList() {
  // Only signed-in users may see store data.
  await auth.protect();

  // Each Clerk organization only sees its own store.
  const { orgId } = await auth();
  if (!orgId) {
    return <p className="text-zinc-500">Select an organization first.</p>;
  }

  const store = await getStoreForOrg(orgId);
  if (!store) {
    return <ConnectStorePrompt description="Connect your store to see all your products" />;
  }

  let products: Awaited<ReturnType<typeof getProducts>>;
  try {
    products = await getProducts(store.shopify_domain);
  } catch (e) {
    if (!(e instanceof ShopifyAuthError)) throw e;
    return (
      <p className="text-zinc-500">
        Shopify no longer accepts the connection to {store.shopify_domain}. The app may have been uninstalled.{" "}
        <Link href="/connect-store?reconnect=1" className="underline">
          Reconnect the store
        </Link>
        .
      </p>
    );
  }

  if (products.length === 0) {
    return <p className="text-zinc-500">No products found in the store.</p>;
  }

  return (
    <SearchableProductTable
      products={products.map((product) => {
        const issues = imageIssues(product.images, { mediaHasNextPage: product.mediaHasNextPage });
        return {
          ...toSortableProduct(product, issues),
          status: product.status,
          issues,
          card: <ProductCard key={product.id} product={product} issues={issues} />,
        };
      })}
    />
  );
}
