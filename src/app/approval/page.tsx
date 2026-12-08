/**
 * Approval page: lists every generated image in the active org's store that is still a draft, or approved but not
 * yet uploaded to Shopify, grouped by product and ready to approve, retry or reject.
 */

import Link from "next/link";
import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { sql } from "@/lib/db";
import { IMAGE_TYPE_LABELS, isImageType } from "@/lib/image-types";
import { ShopifyAuthError } from "@/lib/shopify/client";
import { getProductTitles, productUrlId } from "@/lib/shopify/products";
import { isCropArea } from "@/lib/source-image";
import { createSignedImageUrls, createSignedSourceImageUrls } from "@/lib/supabase/storage";
import { UPLOAD_TIMEOUT } from "./upload-timeout";
import { ApprovalGroups, type ApprovalGroup } from "./approval-groups";
import { PageHeader } from "@/components/page-header";
import { ConnectStorePrompt } from "@/components/connect-store-prompt";
import { getStoreForOrg } from "@/lib/store";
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
            <p className="text-secondary dark:text-zinc-400">Loading…</p>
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
  shopify_product_id: string;
  type: string;
  /** Set for a source from Shopify. */
  source_image_url: string | null;
  /** Set for a source uploaded from the device, in the "source-images" bucket. */
  source_storage_path: string | null;
  /** The part of the source the AI got, or null for the whole image. Checked with isCropArea before it is used. */
  source_crop: unknown;
  storage_path: string;
  /** When the file shown was generated; set again by Generate again. */
  generated_at: Date;
  /** True for an approved image that is being uploaded to Shopify right now. */
  uploading: boolean;
  /** True for an approved image whose upload to Shopify failed (or crashed). */
  upload_failed: boolean;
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

  // Each Clerk organization only sees its own store.
  const store = await getStoreForOrg(orgId);
  if (!store) {
    return (
      <>
        <ApprovalHeader />
        <ConnectStorePrompt description="Connect your store to see images waiting for approval" />
      </>
    );
  }

  // The join on auth_org_id is the org check itself, not only the store lookup above.
  // An approved image without a media ID is uploading (started less than UPLOAD_TIMEOUT ago) or failed;
  // it stays here until it is in Shopify or rejected. Failed uploads come first, so they are not missed
  // below a long list of drafts.
  const drafts = await sql<DraftImage[]>`
    SELECT gi.id, gi.shopify_product_id, gi.type, gi.source_image_url, gi.source_storage_path, gi.source_crop, gi.storage_path, gi.generated_at, uploading,
           gi.width, gi.height, gi.file_size,
           gi.status = 'approved' AND NOT uploading AS upload_failed
    FROM generated_image gi
    CROSS JOIN LATERAL (
      SELECT coalesce(gi.upload_started_at > now() - ${UPLOAD_TIMEOUT}::interval, false) AS uploading
    ) u
    JOIN store s ON s.id = gi.store_id
    WHERE s.auth_org_id = ${orgId}
      AND ${awaitingApprovalCondition()}
    ORDER BY upload_failed DESC, gi.created_at DESC
  `;

  if (drafts.length === 0) {
    return (
      <>
        <ApprovalHeader />
        <p className="text-secondary">
          No images are waiting for approval.{" "}
          <Link href="/products" className="underline">
            Generate images from a product
          </Link>
          .
        </p>
      </>
    );
  }

  let titles: Map<string, string>;
  try {
    titles = await getProductTitles(
      store.shopify_domain,
      drafts.map((d) => d.shopify_product_id),
    );
  } catch (e) {
    if (!(e instanceof ShopifyAuthError)) throw e;
    return (
      <>
        <ApprovalHeader />
        <p className="text-secondary">
          Shopify no longer accepts the connection to {store.shopify_domain}. The app may have been uninstalled.{" "}
          <Link href="/connect-store?reconnect=1" className="underline">
            Reconnect the store
          </Link>
          .
        </p>
      </>
    );
  }

  const sourcePaths = drafts.flatMap((d) => (d.source_storage_path ? [d.source_storage_path] : []));
  const [imageUrls, sourceUrls] = await Promise.all([
    createSignedImageUrls(drafts.map((d) => d.storage_path)),
    createSignedSourceImageUrls(sourcePaths),
  ]);

  // A Map keeps the order groups are first seen in, so the query's order (failed uploads first) carries over to the
  // groups, and to the images inside each group.
  const groups = new Map<string, ApprovalGroup>();
  for (const draft of drafts) {
    let group = groups.get(draft.shopify_product_id);
    if (!group) {
      const productTitle = titles.get(draft.shopify_product_id) ?? null;
      group = {
        productId: draft.shopify_product_id,
        productTitle,
        productHref: productTitle === null ? null : `/products/${productUrlId(draft.shopify_product_id)}`,
        images: [],
      };
      groups.set(draft.shopify_product_id, group);
    }
    group.images.push({
      id: draft.id,
      uploading: draft.uploading,
      uploadFailed: draft.upload_failed,
      // The type column is checked in the app, not the database, so an unknown value is shown as-is.
      typeLabel: isImageType(draft.type) ? IMAGE_TYPE_LABELS[draft.type] : draft.type,
      originalUrl:
        draft.source_image_url ?? (draft.source_storage_path && sourceUrls.get(draft.source_storage_path)) ?? null,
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
