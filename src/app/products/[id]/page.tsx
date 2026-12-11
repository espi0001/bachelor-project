/**
 * Product page: shows one product from the active org's Instant catalog, its images with each image's issues, and
 * which image requirements the product meets, with a fix for the main image. Saves the images, pixel checked, as the
 * image check.
 */

import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { GenerateImagesDialog } from "@/components/generate-form/generate-images-dialog";
import { UpscaleImagesDialog } from "@/components/generate-form/upscale-images-dialog";
import { imageRoleLabel } from "@/components/image-role-label";
import { imageStatus, issueLines } from "@/components/image-issues/image-status";
import { IssueSummary } from "@/components/image-issues/issue-summary";
import { Badge } from "@/components/ui/badge";
import { hasUncheckedImageType, imageIssues, issuesForImage, mainImageCandidates } from "@/lib/image-requirements";
import { imageTypesForCategory } from "@/lib/image-types";
import { InstantApiError } from "@/lib/instant/client";
import { getStoredPixels, saveImageCheck } from "@/lib/instant/image-check";
import { getInstantProduct } from "@/lib/instant/products";
import { getOrganizationSettings, type OrganizationSettings } from "@/lib/organization-settings";
import { withPixelChecks } from "@/lib/pixel-check";
import { productHref, productIdFromSlug } from "@/lib/product-url";
import { isLifestyleStyle, LIFESTYLE_STYLES } from "@/lib/photoroom/lifestyle-styles";
import type { PixelFacts, Product, ProductImage } from "@/lib/product";
import { MainImageFixDialog } from "./main-image-fix-dialog";
import { ProductSkeleton } from "./product-skeleton";
import { RequirementsPanel } from "./requirements-panel";

export const metadata = {
  title: "Product",
};

export default function ProductPage({ params }: PageProps<"/products/[id]">) {
  return (
    <div className="">
      {/* With cacheComponents, params are request data and must be read inside Suspense. */}
      <Suspense fallback={<ProductSkeleton />}>
        {params.then(({ id }) => (
          <ProductDetail urlSlug={id} />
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

async function ProductDetail({ urlSlug }: { urlSlug: string }) {
  // Only signed-in users may see product data.
  await auth.protect();

  // Instant reads the organization from the session token, so without one it has no products to return.
  const { orgId } = await auth();
  if (!orgId) {
    return <p className="text-zinc-500">Select an organization first.</p>;
  }

  // The URL is "{product name}-{id}". Only the id finds the product: names are not unique. It comes from the URL, so
  // anyone can change it. Only UUIDs are valid, and Instant only returns products of the organization in the token.
  const productId = productIdFromSlug(urlSlug);
  if (!productId) notFound();

  let product: Product | null;
  let settings: OrganizationSettings;
  let storedPixels: Map<string, PixelFacts>;
  try {
    [product, settings, storedPixels] = await Promise.all([
      getInstantProduct(productId),
      getOrganizationSettings(orgId),
      getStoredPixels(orgId, productId),
    ]);
  } catch (e) {
    if (!(e instanceof InstantApiError)) throw e;
    console.error(e);
    return (
      <p role="alert" className="text-zinc-500">
        Instant did not return the product (status {e.status}). Try again in a moment.
      </p>
    );
  }
  if (!product) notFound();

  // An old link (only the id, or a name the product no longer has) goes to the URL with the current name. Not a
  // permanent redirect, because the name can change again. Inside Suspense, so Next redirects in the browser.
  const href = productHref(product.id, product.title);
  if (href !== `/products/${urlSlug}`) redirect(href);

  // Instant has no pixel facts, so the page shows those of the last check. Downloading every image here would make
  // the page wait; an image added since the last check shows the pixel rules as not checked until the next visit.
  // A const copy, because TypeScript does not narrow the `let` inside the callback below.
  const pixelsOf = storedPixels;
  product = {
    ...product,
    images: product.images.map((image) => ({ ...image, pixels: pixelsOf.get(image.id) ?? null })),
  };

  // The page has every image of the product anyway, so it saves them as the product's image check. Then the overview
  // is up to date for this product without a sync. Images without pixel facts are pixel checked first. After the
  // response, so the page is not slower for it.
  const checkedProduct = product;
  after(async () => {
    try {
      await saveImageCheck(orgId, checkedProduct.id, await withPixelChecks(checkedProduct.images));
    } catch (e) {
      console.error(`Saving the image check of ${checkedProduct.id} failed:`, e);
    }
  });

  const imageCount = product.images.length;
  // Same call as the product list, so the status here matches the badge there.
  const productIssues = imageIssues(product.images, {
    mediaHasNextPage: product.mediaHasNextPage,
  });
  const productStatus = imageStatus(productIssues, product.images);
  // The Generate button in the header and the one in the main image's Fix dialog open the same dialog.
  const generateProps = {
    productId: product.id,
    productTitle: product.title,
    imageTypes: imageTypesForCategory(product.categoryId),
    sourceImages: product.images,
    lifestyleHint: lifestyleHint(settings.lifestyleStyle, settings.visualToneOfVoice),
  };

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-6 text-sm text-zinc-500">
        <ol className="flex items-center gap-2">
          <li>
            <Link href="/overview" className="hover:underline">
              Overview
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="text-foreground">
            {product.title}
          </li>
        </ol>
      </nav>

      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-3xl font-semibold">{product.title}</h1>
          <p className="mt-1 flex items-center gap-2 text-zinc-500">
            {imageCount} image{imageCount === 1 ? "" : "s"}
            <span aria-hidden="true">·</span>
            <Badge variant={productStatus.variant}>{productStatus.label}</Badge>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {/* Only the product's own images can be upscaled, so it is disabled when there are none. */}
          <UpscaleImagesDialog productId={product.id} productTitle={product.title} images={product.images} />
          {/* Works without product images too: the source can be uploaded from the device (BA-150). */}
          <GenerateImagesDialog {...generateProps} />
        </div>
      </div>

      {/* Images first on small screens: they are what the page is about. */}
      <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
        <section
          aria-labelledby="product-images-heading"
          className="rounded-xl border border-black/10 p-6 lg:col-span-2 dark:border-white/15"
        >
          <h2 id="product-images-heading" className="mb-6 text-lg font-semibold">
            Product images
          </h2>

          {product.mediaHasNextPage && (
            <p className="mb-4 typography-body-sm text-secondary dark:text-zinc-400">
              This product has more media than were fetched, so only the images below were checked.
            </p>
          )}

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
                      {imageRoleLabel(i, imageCount)} ·{" "}
                      {image.width && image.height ? `${image.width} × ${image.height} px` : "size unknown"}
                    </figcaption>
                  </figure>
                  <ImageIssueStatus image={image} position={i} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <RequirementsPanel
          issues={productIssues}
          images={product.images}
          mainImageFix={
            <MainImageFixDialog
              candidates={mainImageCandidates(product.images)}
              untypedCount={product.images.slice(1).filter(hasUncheckedImageType).length}
              generateProps={generateProps}
            />
          }
        />
      </div>
    </>
  );
}

/** One image's status badge and the rules it breaks, so the user can see which image needs fixing. */
function ImageIssueStatus({ image, position }: { image: ProductImage; position: number }) {
  const issues = issuesForImage(image, position);
  const status = imageStatus(issues, [image]);
  const lines = issueLines(issues, [image]);

  return (
    <div className="mt-2 flex flex-col gap-2">
      <div>
        <Badge variant={status.variant}>{status.label}</Badge>
      </div>
      {lines.length > 0 && <IssueSummary issues={lines} />}
    </div>
  );
}
