/**
 * Product page: one product from the org's Instant catalog, its main and extra images and their issues, the requirements
 * it meets, fixes for the main image and a banner for images awaiting approval. Saves the images as the image check.
 */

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
import type { ImageRuleId } from "@/lib/image-rules/catalog";
import { countAwaitingApprovalForProduct } from "@/lib/awaiting-approval";
import { imageTypesForCategory } from "@/lib/image-types";
import { InstantApiError } from "@/lib/instant/client";
import { saveImageCheck } from "@/lib/instant/image-check";
import { getInstantProduct } from "@/lib/instant/products";
import { getOrganizationSettings, type OrganizationSettings } from "@/lib/organization-settings";
import { productHref, productIdFromSlug } from "@/lib/product-url";
import { isLifestyleStyle, LIFESTYLE_STYLES } from "@/lib/photoroom/lifestyle-styles";
import type { Product, ProductImage } from "@/lib/product";
import { ApprovalBanner } from "./approval-banner";
import { MainImageCallout } from "./main-image-callout";
import { imageSizeLabel } from "./image-size-label";
import type { MainImageFix } from "./main-image-fix-dialog";
import { MakeMainImageButton } from "./make-main-image-button";
import { ProductImageFrame } from "./product-image-frame";
import { ProductSkeleton } from "./product-skeleton";
import { RequirementsPanel } from "./requirements-panel";

/** The rule the main image fix is for. The callout replaces its issue line under the main image. */
const MAIN_IMAGE_RULE: ImageRuleId = "main-lifestyle-image";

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
    return <p className="text-secondary dark:text-zinc-400">Select an organization first.</p>;
  }

  // The URL is "{product name}-{id}". Only the id finds the product: names are not unique. It comes from the URL, so
  // anyone can change it. Only UUIDs are valid, and Instant only returns products of the organization in the token.
  const productId = productIdFromSlug(urlSlug);
  if (!productId) notFound();

  let product: Product | null;
  let settings: OrganizationSettings;
  let awaitingApprovalCount: number;
  try {
    [product, settings, awaitingApprovalCount] = await Promise.all([
      getInstantProduct(productId),
      getOrganizationSettings(orgId),
      countAwaitingApprovalForProduct(orgId, productId),
    ]);
  } catch (e) {
    if (!(e instanceof InstantApiError)) throw e;
    console.error(e);
    return (
      <p role="alert" className="text-secondary dark:text-zinc-400">
        Instant did not return the product (status {e.status}). Try again in a moment.
      </p>
    );
  }
  if (!product) notFound();

  // An old link (only the id, or a name the product no longer has) goes to the URL with the current name. Not a
  // permanent redirect, because the name can change again. Inside Suspense, so Next redirects in the browser.
  const href = productHref(product.id, product.title);
  if (href !== `/products/${urlSlug}`) redirect(href);

  // The page has every image of the product anyway, so it saves them as the product's image check. Then the overview
  // is up to date for this product without a sync. After the response, so the page is not slower for it.
  const checkedProduct = product;
  after(async () => {
    try {
      await saveImageCheck(orgId, checkedProduct.id, checkedProduct.images);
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
  const mainNeedsFix = productIssues.some((issue) => issue.ruleId === MAIN_IMAGE_RULE);
  const candidates = mainImageCandidates(product.images);
  const candidateIds = new Set(candidates.map((image) => image.id));
  const fixProps = {
    candidates,
    untypedCount: product.images.slice(1).filter(hasUncheckedImageType).length,
    generateProps,
  };

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-6 text-sm text-secondary dark:text-zinc-400">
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
          <p className="mt-1 flex items-center gap-2 text-secondary dark:text-zinc-400">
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

      {awaitingApprovalCount > 0 && (
        <div className="mb-6">
          <ApprovalBanner productId={product.id} count={awaitingApprovalCount} />
        </div>
      )}

      {/* Images first on small screens: they are what the page is about. */}
      <div className="grid gap-6 xl:grid-cols-3 xl:items-start">
        <section
          aria-labelledby="product-images-heading"
          className="rounded-xl border border-default p-6 xl:col-span-2 dark:border-white/15"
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
            <p className="text-secondary dark:text-zinc-400">This product has no images yet.</p>
          ) : (
            <div className="flex flex-col gap-8">
              <MainImage
                image={product.images[0]}
                productTitle={product.title}
                fix={mainNeedsFix ? fixProps : null}
              />

              {imageCount > 1 && (
                <div>
                  <h3 className="mb-4 typography-label text-secondary dark:text-zinc-400">Extra images</h3>
                  <ul role="list" className="grid grid-cols-2 gap-6 sm:grid-cols-3">
                    {product.images.slice(1).map((image, extraIndex) => {
                      const position = extraIndex + 1;
                      const captionId = `image-caption-${image.id}`;
                      // Only offered when the main image needs it, so the button is not noise on a good product.
                      const canBeMain = mainNeedsFix && candidateIds.has(image.id);
                      return (
                        <li key={image.id}>
                          <figure>
                            <ProductImageFrame image={image} fallbackAlt={product.title} size={320} />
                            <figcaption id={captionId} className="mt-2 typography-caption-sm text-secondary dark:text-zinc-400">
                              {imageRoleLabel(position, imageCount)} · {imageSizeLabel(image)}
                            </figcaption>
                          </figure>
                          {canBeMain && (
                            <div className="mt-2 flex flex-col gap-2 rounded-lg bg-success p-3">
                              <p className="flex items-start gap-2 typography-caption-sm text-success">
                                <span aria-hidden="true">✓</span>
                                Shows only the product, so it works as main image
                              </p>
                              <MakeMainImageButton
                                productId={product.id}
                                imageId={image.id}
                                describedBy={captionId}
                              />
                            </div>
                          )}
                          <ImageIssueStatus image={image} position={position} />
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </div>
          )}
        </section>

        <RequirementsPanel
          issues={productIssues}
          images={product.images}
        />
      </div>
    </>
  );
}

/**
 * The main image on its own row, bigger than the extras, so the user sees which image Google shows first. When it does
 * not clearly show the product, the explanation and the fix sit right next to it.
 */
function MainImage({
  image,
  productTitle,
  fix,
}: {
  image: ProductImage;
  productTitle: string;
  fix: MainImageFix | null;
}) {
  // A container query, not a breakpoint: next to the requirements panel the section is narrow even on a wide screen,
  // and a side-by-side row there leaves the callout's button too little room.
  return (
    <div className="@container">
      <div className="flex flex-col gap-4 @2xl:flex-row @2xl:items-start @2xl:gap-6">
        <div className="w-full max-w-72 @2xl:w-64 @2xl:shrink-0">
          <ProductImageFrame image={image} fallbackAlt={productTitle} size={512} isMain />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div>
            <h3 className="typography-label">Main image</h3>
            <p className="typography-caption-sm text-secondary dark:text-zinc-400">
              First image in Instant · {imageSizeLabel(image)}
            </p>
          </div>
          <ImageIssueStatus image={image} position={0} hideRule={fix ? MAIN_IMAGE_RULE : undefined} />
          {fix && <MainImageCallout {...fix} />}
        </div>
      </div>
    </div>
  );
}

/** One image's status badge and the rules it breaks, so the user can see which image needs fixing. */
function ImageIssueStatus({
  image,
  position,
  hideRule,
}: {
  image: ProductImage;
  position: number;
  /** A rule explained elsewhere on the card, so it is not listed twice. */
  hideRule?: ImageRuleId;
}) {
  const issues = issuesForImage(image, position);
  const status = imageStatus(issues, [image]);
  const lines = issueLines(
    issues.filter((issue) => issue.ruleId !== hideRule),
    [image],
  );

  return (
    <div className="mt-2 flex flex-col gap-2">
      <div>
        <Badge variant={status.variant}>{status.label}</Badge>
      </div>
      {lines.length > 0 && <IssueSummary issues={lines} />}
    </div>
  );
}
