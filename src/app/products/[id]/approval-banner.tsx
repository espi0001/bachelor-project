/**
 * Banner on the product page when the product has images waiting for approval (Figma "Approval banner", 546:2700).
 * Its button opens the approval page scrolled to this product.
 */

import { ButtonLink } from "@/components/ui/button-link";
import { Card } from "@/components/ui/card";
import { approvalHref } from "@/lib/approval-url";

type ApprovalBannerProps = {
  productId: string;
  /** How many of the product's images wait on the approval page. Above 0, or the page does not show the banner. */
  count: number;
};

// Figma only has the plural text; the singular is written to match it.
const TEXT = {
  one: {
    heading: "A new image is ready to review",
    body: "It is not sent to Shopify or your feeds until you approve it.",
    unit: "image",
  },
  many: {
    heading: "New images are ready to review",
    body: "They are not sent to Shopify or your feeds until you approve them.",
    unit: "images",
  },
} as const;

export function ApprovalBanner({ productId, count }: ApprovalBannerProps) {
  const text = TEXT[count === 1 ? "one" : "many"];

  return (
    // Stacked on phones so the button does not squeeze the text; one row from sm up as in Figma.
    <Card
      as="section"
      aria-labelledby="approval-banner-heading"
      className="flex flex-col gap-4 py-3 pr-4 pl-5 sm:flex-row sm:items-center"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h2 id="approval-banner-heading" className="typography-heading-section text-primary dark:text-zinc-100">
          {text.heading}
        </h2>
        <p className="typography-body-sm text-secondary dark:text-zinc-400">
          {text.body}
        </p>
      </div>
      <ButtonLink
        href={approvalHref(productId)}
        trailingIcon="arrow-right"
        className="shrink-0 self-start sm:self-auto"
      >
        {count} {text.unit} waiting for approval
      </ButtonLink>
    </Card>
  );
}
