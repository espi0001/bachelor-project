/**
 * Banner on the product page when the product has images or alt texts waiting for approval (Figma "Approval banner",
 * 546:2700). Its button opens the approval page scrolled to this product.
 */

import { ButtonLink } from "@/components/ui/button-link";
import { Card } from "@/components/ui/card";
import { approvalHref } from "@/lib/approval-url";

type ApprovalBannerProps = {
  productId: string;
  /** How many of the product's images and alt texts wait on the approval page. Together above 0, or it is not shown. */
  images: number;
  altTexts: number;
};

function countText(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** What waits, for the heading. Figma only has the text for images; the others are written to match it. */
function subjectText(images: number, altTexts: number): string {
  if (images > 0 && altTexts > 0) return "New images and alt texts";
  if (altTexts === 1) return "A new alt text";
  if (altTexts > 1) return "New alt texts";
  return images === 1 ? "A new image" : "New images";
}

export function ApprovalBanner({ productId, images, altTexts }: ApprovalBannerProps) {
  const isOne = images + altTexts === 1;
  const counts = [
    ...(images > 0 ? [countText(images, "image", "images")] : []),
    ...(altTexts > 0 ? [countText(altTexts, "alt text", "alt texts")] : []),
  ].join(" and ");

  return (
    // Stacked on phones so the button does not squeeze the text; one row from sm up as in Figma.
    <Card
      as="section"
      aria-labelledby="approval-banner-heading"
      className="flex flex-col gap-4 py-3 pr-4 pl-5 sm:flex-row sm:items-center"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h2 id="approval-banner-heading" className="typography-heading-section text-primary dark:text-zinc-100">
          {subjectText(images, altTexts)} {isOne ? "is" : "are"} ready to review
        </h2>
        <p className="typography-body-sm text-secondary dark:text-zinc-400">
          {isOne
            ? "It is not sent to Shopify or your feeds until you approve it."
            : "They are not sent to Shopify or your feeds until you approve them."}
        </p>
      </div>
      <ButtonLink
        href={approvalHref(productId)}
        trailingIcon="arrow-right"
        className="shrink-0 self-start sm:self-auto"
      >
        {counts} waiting for approval
      </ButtonLink>
    </Card>
  );
}
