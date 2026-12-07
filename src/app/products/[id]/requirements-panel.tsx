/** The product's requirements panel: every active image rule with an OK, Error, Warning or Not checked badge. */

import { hasUnknownFileSize, hasUnknownSize } from "@/components/image-issues/image-status";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import type { ImageIssue } from "@/lib/image-requirements";
import { imageRule, type ImageRule, type ImageRuleId } from "@/lib/image-rules/catalog";
import type { ProductImage } from "@/lib/shopify/products";
//
// Alt text is a WCAG rule, not a Google one, so it gets its own group instead of being labelled Google.
const GROUPS: { heading: string; ruleIds: ImageRuleId[] }[] = [
  {
    heading: "Google Merchant",
    ruleIds: [
      "no-image",
      "main-under-minimum",
      "main-over-maximum",
      "main-over-file-size",
      "extra-under-minimum",
      "extra-over-maximum",
      "extra-over-file-size",
      "too-many-extra-images",
    ],
  },
  { heading: "Accessibility", ruleIds: ["no-alt-text"] },
];

// Rules that look at the extra images too. The main image is always in the first page of media, so only these
// can miss images when the scan is incomplete.
const EXTRA_IMAGE_RULES: ImageRuleId[] = [
  "extra-under-minimum",
  "extra-over-maximum",
  "extra-over-file-size",
  "too-many-extra-images",
];
const RULES_OVER_EXTRA_IMAGES: ImageRuleId[] = [...EXTRA_IMAGE_RULES, "no-alt-text"];

// Rules that need an image's width and height, or its file size. Shopify can leave either out.
const DIMENSION_RULES: ImageRuleId[] = [
  "main-under-minimum",
  "main-over-maximum",
  "extra-under-minimum",
  "extra-over-maximum",
];
const FILE_SIZE_RULES: ImageRuleId[] = ["main-over-file-size", "extra-over-file-size"];

type RowStatus = { variant: BadgeVariant; label: string };

const NOT_CHECKED: RowStatus = { variant: "warning", label: "Not checked" };

/**
 * A rule with no issue has only passed if it saw every image it covers. It has not when the product has no images,
 * when the scan stopped before the last images, or (for size and file-size rules) when an image it covers had no
 * size or file size. Main-image rules cover only the first image; extra-image rules cover the rest.
 * Same reasoning as `imageStatus`, so the panel never shows OK for something that was not checked.
 */
function rowStatus(rule: ImageRule, issues: ImageIssue[], images: ProductImage[], isScanIncomplete: boolean): RowStatus {
  const issue = issues.find((candidate) => candidate.ruleId === rule.id);
  if (issue) {
    return issue.severity === "error"
      ? { variant: "error", label: "Error" }
      : { variant: "warning", label: "Warning" };
  }
  if (images.length === 0 && rule.id !== "no-image") return NOT_CHECKED;
  if (isScanIncomplete && RULES_OVER_EXTRA_IMAGES.includes(rule.id)) return NOT_CHECKED;
  const coveredImages = EXTRA_IMAGE_RULES.includes(rule.id) ? images.slice(1) : images.slice(0, 1);
  if (DIMENSION_RULES.includes(rule.id) && hasUnknownSize(coveredImages)) return NOT_CHECKED;
  if (FILE_SIZE_RULES.includes(rule.id) && hasUnknownFileSize(coveredImages)) return NOT_CHECKED;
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
  const withCoverage: typeof GROUPS = isScanIncomplete
    ? [...GROUPS, { heading: "Check coverage", ruleIds: ["scan-incomplete"] }]
    : GROUPS;
  // With no extra images there is nothing for the extra-image rules to check, and an OK there would read as a pass.
  const groups = withCoverage.map((group) =>
    images.length <= 1
      ? { ...group, ruleIds: group.ruleIds.filter((id) => !EXTRA_IMAGE_RULES.includes(id)) }
      : group,
  );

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
                const status = rowStatus(rule, issues, images, isScanIncomplete);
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
