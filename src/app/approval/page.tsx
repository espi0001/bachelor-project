/**
 * Approval page: lists every generated image of the active organization's Instant products that is still a draft,
 * ready to approve or reject. Sending an approved image to Instant is not built yet.
 */

import Link from "next/link";
import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { sql } from "@/lib/db";
import { IMAGE_TYPE_LABELS, isImageType } from "@/lib/image-types";
import { getInstantMediaUrl } from "@/lib/instant/images";
import { getInstantProductTitles } from "@/lib/instant/products";
import { createSignedImageUrls, createSignedSourceImageUrls } from "@/lib/supabase/storage";
import { ApprovalCard } from "@/components/approval-card";
import { PageHeader } from "@/components/page-header";

export const metadata = {
  title: "Approval",
};

export default function ApprovalPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Approval" description="Approve or reject AI images before they go to your store." />
      <Suspense fallback={<p className="text-secondary dark:text-zinc-400">Loading…</p>}>
        <ApprovalContent />
      </Suspense>
    </div>
  );
}

type DraftImage = {
  id: string;
  instant_product_id: string;
  type: string;
  /** The Instant media id of a source from the product. Its link is fetched fresh, since links expire. */
  source_image_id: string | null;
  /** Set for a source uploaded from the device, in the "source-images" bucket. */
  source_storage_path: string | null;
  storage_path: string;
  /** When the file shown was generated; set again by Generate again. */
  generated_at: Date;
};

// auth() and the DB read are per request, so they must render inside Suspense (cacheComponents).
async function ApprovalContent() {
  const { orgId } = await auth.protect();
  if (!orgId) {
    return <p className="text-secondary dark:text-zinc-400">Select an organization first.</p>;
  }

  // Each Clerk organization only sees its own images. Only drafts for now: an approved image leaves the page until
  // sending it to Instant is built, and then a failed send will come back here to be retried.
  const drafts = await sql<DraftImage[]>`
    SELECT id, instant_product_id, type, source_image_id, source_storage_path, storage_path, generated_at
    FROM generated_image
    WHERE auth_org_id = ${orgId}
      AND status = 'draft'
    ORDER BY created_at DESC
  `;

  if (drafts.length === 0) {
    return (
      <p className="text-secondary">
        No images are waiting for approval.{" "}
        <Link href="/overview" className="underline">
          Generate images from a product
        </Link>
        .
      </p>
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

  return (
    <ul className="flex flex-col gap-4">
      {drafts.map((draft) => (
        <li key={draft.id}>
          <ApprovalCard
            imageId={draft.id}
            uploading={false}
            uploadFailed={false}
            // The type column is checked in the app, not the database, so an unknown value is shown as-is.
            typeLabel={isImageType(draft.type) ? IMAGE_TYPE_LABELS[draft.type] : draft.type}
            productTitle={titles.get(draft.instant_product_id) ?? null}
            originalUrl={
              (draft.source_image_id && mediaUrls.get(draft.source_image_id)) ??
              (draft.source_storage_path && sourceUrls.get(draft.source_storage_path)) ??
              null
            }
            generatedUrl={imageUrls.get(draft.storage_path) ?? null}
            storagePath={draft.storage_path}
            generatedAt={draft.generated_at}
          />
        </li>
      ))}
    </ul>
  );
}
