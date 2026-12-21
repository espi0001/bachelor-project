/**
 * Approval page: lists every generated image of the active org that is still a draft, or approved but not yet uploaded
 * to Instant, and every AI alt text draft, grouped by product and ready to approve, retry or reject. Product names,
 * source images and the images the alt texts are for come from Instant.
 */

import Link from "next/link";
import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { sql } from "@/lib/db";
import { IMAGE_TYPE_LABELS, isImageType } from "@/lib/image-types";
import { toneOfVoiceLabel } from "@/lib/photoroom/lifestyle-styles";
import { getInstantMediaUrl } from "@/lib/instant/images";
import { InstantApiError } from "@/lib/instant/client";
import { getInstantProductTitles, getProductImages, mapWithLimit } from "@/lib/instant/products";
import { imageRoleLabel } from "@/components/image-role-label";
import type { ProductImage } from "@/lib/product";
import { productHref } from "@/lib/product-url";
import { isCropArea } from "@/lib/source-image";
import { createSignedImageUrls, createSignedSourceImageUrls } from "@/lib/supabase/storage";
import { UPLOAD_TIMEOUT } from "./upload-timeout";
import { ApprovalGroups, type ApprovalGroup } from "./approval-groups";
import { ApprovalSkeleton } from "./approval-skeleton";
import { PageHeader } from "@/components/page-header";
import { awaitingApprovalCondition } from "@/lib/awaiting-approval";
import { revisionOf } from "@/lib/alt-text-suggestion";

export const metadata = {
  title: "Approval",
};

const PAGE_TITLE = "Approve images";
const NOTHING_SENT_TEXT = "Nothing is sent to the shop or feeds until you approve.";

export default function ApprovalPage() {
  return (
    <div className="flex flex-col gap-6">
      {/* The header is inside Suspense because its description counts the images, which needs the database. */}
      <Suspense
        fallback={
          <>
            <ApprovalHeader />
            <ApprovalSkeleton />
          </>
        }
      >
        <ApprovalContent />
      </Suspense>
    </div>
  );
}

/** The header has a count only when images were found; otherwise it just says what approving does. */
function ApprovalHeader({ description = NOTHING_SENT_TEXT }: { description?: string }) {
  return <PageHeader title={PAGE_TITLE} description={description} />;
}

function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

type DraftImage = {
  id: string;
  instant_product_id: string;
  type: string;
  /** The Instant media id of a source from the product. Its link is fetched now, because some of Instant's links expire. */
  source_image_id: string | null;
  /** Set for a source uploaded from the device, in the "source-images" bucket. */
  source_storage_path: string | null;
  /** The part of the source the AI got, or null for the whole image. Checked with isCropArea before it is used. */
  source_crop: unknown;
  storage_path: string;
  /** When the file shown was generated; set again by Generate again. */
  generated_at: Date;
  /** True for an approved image that is being uploaded to Instant right now. */
  uploading: boolean;
  /** True for an approved image whose upload to Instant failed (or crashed). */
  upload_failed: boolean;
  /** The lifestyle style it was made with ('' for none). Null if not recorded, e.g. not a lifestyle image. */
  lifestyle_style: string | null;
  used_own_details: boolean | null;
  /** Null for an image generated before sizes were saved. */
  width: number | null;
  height: number | null;
  file_size: number | null;
};

/** An AI alt text that waits for approval. */
type AltTextDraftRow = {
  id: string;
  instant_product_id: string;
  instant_media_id: string;
  text: string;
  /** See AltTextDraft. */
  revision: string;
};

/**
 * The product's images in Instant's order, or null if the product no longer exists or Instant failed. A failure only
 * costs the alt text cards their preview, so it does not stop the page from rendering.
 */
async function productImagesOrNull(productId: string): Promise<ProductImage[] | null> {
  try {
    // The cards need only ids, links and order, so the image types are not looked up (no field-option requests).
    return await getProductImages(productId, async () => null);
  } catch (e) {
    if (!(e instanceof InstantApiError && e.status === 404)) {
      console.error(`Reading the images of product ${productId} for its alt texts failed:`, e);
    }
    return null;
  }
}

// auth() and the DB read are per request, so they must render inside Suspense (cacheComponents).
async function ApprovalContent() {
  const { orgId } = await auth.protect();
  if (!orgId) {
    return (
      <>
        <ApprovalHeader />
        <p className="text-secondary dark:text-zinc-400">Select an organization first.</p>
      </>
    );
  }

  // Each Clerk organization only sees its own images. An approved image without a media id is uploading (started less
  // than UPLOAD_TIMEOUT ago) or failed; it stays here until it is in Instant or rejected. Failed uploads come first, so
  // they are not missed below a long list of drafts.
  const draftsQuery = sql<DraftImage[]>`
    SELECT gi.id, gi.instant_product_id, gi.type, gi.source_image_id, gi.source_storage_path, gi.source_crop,
           gi.storage_path, gi.generated_at, gi.width, gi.height, gi.file_size, gi.lifestyle_style, gi.used_own_details,
           uploading,
           gi.status = 'approved' AND NOT uploading AS upload_failed
    FROM generated_image gi
    CROSS JOIN LATERAL (
      SELECT coalesce(gi.upload_started_at > now() - ${UPLOAD_TIMEOUT}::interval, false) AS uploading
    ) u
    WHERE gi.auth_org_id = ${orgId}
      AND ${awaitingApprovalCondition()}
    ORDER BY upload_failed DESC, gi.created_at DESC
  `;
  const altTextsQuery = sql<AltTextDraftRow[]>`
    SELECT id, instant_product_id, instant_media_id, text, ${revisionOf()} AS revision
    FROM alt_text_suggestion
    WHERE auth_org_id = ${orgId}
      AND status = 'draft'
    ORDER BY created_at DESC
  `;
  const [drafts, altTextDrafts] = await Promise.all([draftsQuery, altTextsQuery]);

  if (drafts.length === 0 && altTextDrafts.length === 0) {
    return (
      <>
        <ApprovalHeader />
        <p className="text-secondary">
          Nothing is waiting for approval.{" "}
          <Link href="/overview" className="rounded-sm focus-ring underline hover:text-primary dark:hover:text-zinc-200">
            Generate images from a product
          </Link>
          .
        </p>
      </>
    );
  }

  const sourcePaths = drafts.flatMap((d) => (d.source_storage_path ? [d.source_storage_path] : []));
  const mediaIds = [...new Set(drafts.flatMap((d) => (d.source_image_id ? [d.source_image_id] : [])))];
  // The alt texts' images, with their place in the gallery, which names them on the card. One request per product.
  const altTextProductIds = [...new Set(altTextDrafts.map((a) => a.instant_product_id))];
  const [titles, imageUrls, sourceUrls, mediaUrls, galleries] = await Promise.all([
    getInstantProductTitles([...drafts, ...altTextDrafts].map((d) => d.instant_product_id)),
    createSignedImageUrls(drafts.map((d) => d.storage_path)),
    createSignedSourceImageUrls(sourcePaths),
    // One request per source image. Fine for a list of drafts; a long list would need a bulk route from Instant.
    Promise.all(mediaIds.map(async (id) => [id, await getInstantMediaUrl(id)] as const)).then((pairs) => new Map(pairs)),
    // A few at a time, like the product titles, so a long list does not hit Instant's rate limit.
    mapWithLimit(altTextProductIds, 8, async (id) => [id, await productImagesOrNull(id)] as const).then(
      (pairs) => new Map(pairs),
    ),
  ]);

  // A Map keeps the order groups are first seen in, so the query's order (failed uploads first) carries over to the
  // groups, and to the images inside each group.
  const groups = new Map<string, ApprovalGroup>();
  function groupOf(productId: string): ApprovalGroup {
    let group = groups.get(productId);
    if (!group) {
      const productTitle = titles.get(productId) ?? null;
      group = {
        productId,
        productTitle,
        productHref: productTitle === null ? null : productHref(productId, productTitle),
        images: [],
        altTexts: [],
      };
      groups.set(productId, group);
    }
    return group;
  }
  for (const draft of drafts) {
    groupOf(draft.instant_product_id).images.push({
      id: draft.id,
      uploading: draft.uploading,
      uploadFailed: draft.upload_failed,
      // The type column is checked in the app, not the database, so an unknown value is shown as-is.
      typeLabel: isImageType(draft.type) ? IMAGE_TYPE_LABELS[draft.type] : draft.type,
      toneOfVoice:
        draft.lifestyle_style === null ? null : toneOfVoiceLabel(draft.lifestyle_style, draft.used_own_details ?? false),
      isUpscale: draft.type === "upscale",
      originalUrl:
        (draft.source_image_id && mediaUrls.get(draft.source_image_id)) ??
        (draft.source_storage_path && sourceUrls.get(draft.source_storage_path)) ??
        null,
      // The column has no constraint on its shape, so a value that is not a valid crop shows the whole image.
      originalCrop: isCropArea(draft.source_crop) ? draft.source_crop : null,
      generatedUrl: imageUrls.get(draft.storage_path) ?? null,
      storagePath: draft.storage_path,
      generatedAt: draft.generated_at,
      // All three are set together, so one null means the size was never saved.
      size:
        draft.width !== null && draft.height !== null && draft.file_size !== null
          ? { width: draft.width, height: draft.height, fileSize: draft.file_size }
          : null,
    });
  }
  // After the images, so a product's generated images come first in its group.
  for (const altText of altTextDrafts) {
    const gallery = galleries.get(altText.instant_product_id) ?? null;
    const index = gallery?.findIndex((image) => image.id === altText.instant_media_id) ?? -1;
    groupOf(altText.instant_product_id).altTexts.push({
      id: altText.id,
      text: altText.text,
      revision: altText.revision,
      // An image Instant did not give (removed, or the request failed) shows "Preview unavailable", so the user can
      // still reject its alt text.
      imageUrl: gallery && index >= 0 ? gallery[index].url : null,
      imageLabel: gallery && index >= 0 ? imageRoleLabel(index, gallery.length) : "Image",
    });
  }

  const waiting = [
    ...(drafts.length > 0 ? [countLabel(drafts.length, "image", "images")] : []),
    ...(altTextDrafts.length > 0 ? [countLabel(altTextDrafts.length, "alt text", "alt texts")] : []),
  ].join(" and ");
  const total = drafts.length + altTextDrafts.length;

  return (
    <ApprovalGroups
      title={PAGE_TITLE}
      description={`${waiting} for ${countLabel(groups.size, "product", "products")} ${total === 1 ? "is" : "are"} waiting. ${NOTHING_SENT_TEXT}`}
      groups={[...groups.values()]}
    />
  );
}
