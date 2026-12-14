/**
 * Approval page: lists every generated image of the active org that is still a draft, or approved but not yet uploaded
 * to Instant, grouped by product and ready to approve, retry or reject. Product names and source images come from
 * Instant.
 */

import Link from "next/link";
import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { sql } from "@/lib/db";
import { IMAGE_TYPE_LABELS, isImageType } from "@/lib/image-types";
import { toneOfVoiceLabel } from "@/lib/photoroom/lifestyle-styles";
import { getInstantMediaUrl } from "@/lib/instant/images";
import { getInstantProductTitles } from "@/lib/instant/products";
import { productHref } from "@/lib/product-url";
import { isCropArea } from "@/lib/source-image";
import { createSignedImageUrls, createSignedSourceImageUrls } from "@/lib/supabase/storage";
import { UPLOAD_TIMEOUT } from "./upload-timeout";
import { ApprovalGroups, type ApprovalGroup } from "./approval-groups";
import { ApprovalSkeleton } from "./approval-skeleton";
import { PageHeader } from "@/components/page-header";
import { awaitingApprovalCondition } from "@/lib/awaiting-approval";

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
  const drafts = await sql<DraftImage[]>`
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

  if (drafts.length === 0) {
    return (
      <>
        <ApprovalHeader />
        <p className="text-secondary">
          No images are waiting for approval.{" "}
          <Link href="/overview" className="underline">
            Generate images from a product
          </Link>
          .
        </p>
      </>
    );
  }

  const sourcePaths = drafts.flatMap((d) => (d.source_storage_path ? [d.source_storage_path] : []));
  const mediaIds = [...new Set(drafts.flatMap((d) => (d.source_image_id ? [d.source_image_id] : [])))];
  const [titles, imageUrls, sourceUrls, mediaUrls] = await Promise.all([
    getInstantProductTitles(drafts.map((d) => d.instant_product_id)),
    createSignedImageUrls(drafts.map((d) => d.storage_path)),
    createSignedSourceImageUrls(sourcePaths),
    // One request per source image. Fine for a list of drafts; a long list would need a bulk route from Instant.
    Promise.all(mediaIds.map(async (id) => [id, await getInstantMediaUrl(id)] as const)).then((pairs) => new Map(pairs)),
  ]);

  // A Map keeps the order groups are first seen in, so the query's order (failed uploads first) carries over to the
  // groups, and to the images inside each group.
  const groups = new Map<string, ApprovalGroup>();
  for (const draft of drafts) {
    let group = groups.get(draft.instant_product_id);
    if (!group) {
      const productTitle = titles.get(draft.instant_product_id) ?? null;
      group = {
        productId: draft.instant_product_id,
        productTitle,
        productHref: productTitle === null ? null : productHref(draft.instant_product_id, productTitle),
        images: [],
      };
      groups.set(draft.instant_product_id, group);
    }
    group.images.push({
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

  return (
    <ApprovalGroups
      title={PAGE_TITLE}
      description={`${countLabel(drafts.length, "image", "images")} for ${countLabel(groups.size, "product", "products")} ${drafts.length === 1 ? "is" : "are"} waiting. ${NOTHING_SENT_TEXT}`}
      groups={[...groups.values()]}
    />
  );
}
