/** The product's requirements panel: every active image rule with an OK, Error, Warning or Not checked badge. */

import { hasUnknownSize } from "@/components/image-issues/image-status";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import type { ImageIssue } from "@/lib/image-requirements";
import { imageRule, type ImageRule, type ImageRuleId } from "@/lib/image-rules/catalog";
import type { ProductImage } from "@/lib/shopify/products";

// Alt text is a WCAG rule, not a Google one, so it gets its own group instead of being labelled Google.
const GROUPS: { heading: string; ruleIds: ImageRuleId[] }[] = [
  {
    heading: "Google Merchant",
    ruleIds: ["no-image", "main-under-minimum", "main-over-maximum", "extra-under-minimum", "extra-over-maximum"],
  },
  { heading: "Accessibility", ruleIds: ["no-alt-text"] },
];

type RowStatus = { variant: BadgeVariant; label: string };

/**
 * A size rule with no issue has not passed if an image had no size: the rule skipped that image.
 * Same reasoning as `imageStatus`, so the panel never shows OK for something that was not checked.
 */
function rowStatus(rule: ImageRule, issues: ImageIssue[], images: ProductImage[]): RowStatus {
  const issue = issues.find((candidate) => candidate.ruleId === rule.id);
  if (issue) {
    return issue.severity === "error"
      ? { variant: "error", label: "Error" }
      : { variant: "warning", label: "Warning" };
  }
  if (rule.thresholds && hasUnknownSize(images)) {
    return { variant: "warning", label: "Not checked" };
  }
  return { variant: "success", label: "OK" };
}

type RequirementsPanelProps = {
  /** The product's issues from `imageIssues`, including `scan-incomplete` when it applies. */
  issues: ImageIssue[];
  images: ProductImage[];
};

export function RequirementsPanel({ issues, images }: RequirementsPanelProps) {
  const isScanIncomplete = issues.some((issue) => issue.ruleId === "scan-incomplete");
  // Only shown when it applies: "All images checked" with an OK badge on every product would be noise.
  const groups: typeof GROUPS = isScanIncomplete
    ? [...GROUPS, { heading: "Check coverage", ruleIds: ["scan-incomplete"] }]
    : GROUPS;

  return (
    <section
      aria-labelledby="requirements-heading"
      className="rounded-xl border border-black/10 p-6 dark:border-white/15"
    >
      <h2 id="requirements-heading" className="mb-4 text-lg font-semibold">
        Requirements
      </h2>
      <div className="flex flex-col gap-6">
        {groups.map((group) => (
          <div key={group.heading}>
            <h3 className="mb-2 typography-label-sm text-secondary dark:text-zinc-400">{group.heading}</h3>
            <ul role="list" className="flex flex-col gap-3">
              {group.ruleIds.map((id) => {
                const rule = imageRule(id);
                const status = rowStatus(rule, issues, images);
                return (
                  <li key={id} className="flex items-start justify-between gap-4">
                    <span className="typography-body-sm">{rule.requirementText}</span>
                    <Badge variant={status.variant}>{status.label}</Badge>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
