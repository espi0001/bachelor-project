/**
 * Product page: shows one product from the active org's Shopify store with all its images and each image's issues.
 */

import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { GenerateImagesDialog } from "@/components/generate-form/generate-images-dialog";
import { ConnectStorePrompt } from "@/components/connect-store-prompt";
import { imageStatus } from "@/components/product-list/image-status";
import { IssueSummary, type IssueLine } from "@/components/product-list/issue-summary";
import { Badge } from "@/components/ui/badge";
import { issuesForImage } from "@/lib/image-requirements";
import { imageTypesForCategory } from "@/lib/image-types";
import { isLifestyleStyle, LIFESTYLE_STYLES } from "@/lib/photoroom/lifestyle-styles";
import { getStoreForOrg } from "@/lib/store";
import { ShopifyAuthError } from "@/lib/shopify/client";
import { getProduct, productIdFromUrl, type Product, type ProductImage } from "@/lib/shopify/products";

export const metadata = {
  title: "Product",
};

export default function ProductPage({ params }: PageProps<"/products/[id]">) {
  return (
    <div className="">
      {/* With cacheComponents, params are request data and must be read inside Suspense. */}
      <Suspense fallback={<p className="text-zinc-500">Loading product…</p>}>
        {params.then(({ id }) => (
          <ProductDetail urlId={id} />
        ))}
      </Suspense>
    </div>
  );
}

/** Says which visual tone of voice a lifestyle image will use. A style id the code no longer knows counts as no style. */
function lifestyleHint(savedStyle: string | null, ownDetails: string | null): string {
  const style = isLifestyleStyle(savedStyle) ? LIFESTYLE_STYLES[savedStyle].label : null;
  const hasOwnDetails = Boolean(ownDetails?.trim());
  if (style) return `Uses your visual tone of voice: ${style}${hasOwnDetails ? " and your own details" : ""}.`;
  if (hasOwnDetails) return "Uses your visual tone of voice: your own details.";
  return "No visual tone of voice is set. You can add one in Settings.";
}

async function ProductDetail({ urlId }: { urlId: string }) {
  // Only signed-in users may see store data.
  await auth.protect();

  // Each Clerk organization only sees its own store.
  const { orgId } = await auth();
  if (!orgId) {
    return <p className="text-zinc-500">Select an organization first.</p>;
  }

  const store = await getStoreForOrg(orgId);
  if (!store) {
    return <ConnectStorePrompt description="Connect your store to see this product" />;
  }

  // The ID comes from the URL, so anyone can change it. Only plain numbers are valid,
  // and the lookup only searches this org's store.
  const productId = productIdFromUrl(urlId);
  if (!productId) notFound();

  let product: Product | null;
  try {
    product = await getProduct(store.shopify_domain, productId);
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
  if (!product) notFound();

  const imageCount = product.images.length;

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-6 text-sm text-zinc-500">
        <ol className="flex items-center gap-2">
          <li>
            <Link href="/products" className="hover:underline">
              Products
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="text-foreground">
            {product.title}
          </li>
        </ol>
      </nav>

      <h1 className="text-3xl font-semibold">{product.title}</h1>
      <p className="mb-8 mt-1 text-zinc-500">
        {imageCount} image{imageCount === 1 ? "" : "s"}
      </p>

      <section
        aria-labelledby="product-images-heading"
        className="rounded-xl border border-black/10 p-6 dark:border-white/15"
      >
        <div className="mb-6 flex items-center justify-between gap-4">
          <h2 id="product-images-heading" className="text-lg font-semibold">
            Product images
          </h2>
          {/* Works without Shopify images too: the source can be uploaded from the device (BA-150). */}
          <GenerateImagesDialog
            productUrlId={urlId}
            productTitle={product.title}
            imageTypes={imageTypesForCategory(product.categoryId)}
            sourceImages={product.images}
            lifestyleHint={lifestyleHint(store.lifestyle_style, store.visual_tone_of_voice)}
          />
        </div>

        {imageCount === 0 ? (
          <p className="text-zinc-500">This product has no images yet.</p>
        ) : (
          <ul className="grid grid-cols-2 gap-6 sm:grid-cols-3">
            {product.images.map((image, i) => (
              <li key={image.id}>
                <figure>
                  <Image
                    src={image.url}
                    alt={image.altText ?? product.title}
                    width={320}
                    height={320}
                    className="aspect-square w-full rounded-md border border-black/10 bg-zinc-100 object-contain dark:border-white/15 dark:bg-zinc-900"
                  />
                  <figcaption className="mt-2 text-sm text-zinc-500">
                    Position {i + 1} ·{" "}
                    {image.width && image.height
                      ? `${image.width} × ${image.height} px`
                      : "size unknown"}
                  </figcaption>
                </figure>
                <ImageIssues image={image} position={i} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

/** One image's status badge and the rules it breaks, so the user can see which image needs fixing. */
function ImageIssues({ image, position }: { image: ProductImage; position: number }) {
  const issues = issuesForImage(image, position);
  const status = imageStatus(issues, [image]);
  // Without a size the image could not be checked, so it says so instead of claiming it passed (as the product list does).
  const issueLines: IssueLine[] =
    image.width === null || image.height === null
      ? [...issues, { severity: "attention", text: "Image size unknown" }]
      : issues;

  return (
    <div className="mt-2 flex flex-col gap-2">
      <div>
        <Badge variant={status.variant}>{status.label}</Badge>
      </div>
      {issueLines.length > 0 && <IssueSummary issues={issueLines} />}
    </div>
  );
}
