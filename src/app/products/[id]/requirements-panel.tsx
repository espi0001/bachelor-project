/**
 * The product's requirements checklist (Figma 587:4404): every active image rule grouped by what it covers, with a
 * status icon, a short detail and a count of how many are met.
 */

import type { ReactNode } from "react";
import { hasUnknownFileSize, hasUnknownSize } from "@/components/image-issues/image-status";
import { Card } from "@/components/ui/card";
import { StatusIcon, type StatusIconVariant } from "@/components/ui/status-icon";
import {
  hasBorder,
  hasUncheckedImageType,
  hasUncheckedPixels,
  isSingleColor,
  type ImageIssue,
} from "@/lib/image-requirements";
import { imageRule, type ImageRuleId } from "@/lib/image-rules/catalog";
import type { ProductImage } from "@/lib/product";

const MIN_SIDE = imageRule("extra-under-minimum").thresholds!.minSide!;
const MAX_PIXELS = imageRule("extra-over-maximum").thresholds!.maxPixels!;
const MAX_FILE_BYTES = imageRule("extra-over-file-size").thresholds!.maxBytes!;
const MAX_EXTRA_IMAGES = imageRule("too-many-extra-images").thresholds!.maxCount!;

// The group heading already says which images a rule covers, so the rows use a shorter label than the catalog's
// `requirementText`, which has to stand alone elsewhere.
const GROUPS: { heading: string; rules: { id: ImageRuleId; label: string }[] }[] = [
  {
    heading: "Main image",
    rules: [
      { id: "main-under-minimum", label: "At least 500 × 500 px" },
      { id: "main-over-maximum", label: "At most 64 megapixels" },
      { id: "main-over-file-size", label: "File at most 16 MB" },
      { id: "main-lifestyle-image", label: "Clearly shows the product" },
      { id: "product-framing", label: "Product fills 75–90%" },
    ],
  },
  {
    heading: "Extra images",
    rules: [
      { id: "extra-under-minimum", label: "At least 500 × 500 px" },
      { id: "extra-over-maximum", label: "At most 64 megapixels" },
      { id: "extra-over-file-size", label: "Files at most 16 MB" },
      { id: "too-many-extra-images", label: `At most ${MAX_EXTRA_IMAGES} images` },
    ],
  },
  {
    heading: "All images",
    rules: [
      { id: "single-color-image", label: "Not a single colour" },
      { id: "no-border", label: "No border" },
    ],
  },
  { heading: "Product", rules: [{ id: "no-image", label: imageRule("no-image").requirementText }] },
  // Alt text is a WCAG rule, not a Google one, so it gets its own group.
  { heading: "Accessibility", rules: [{ id: "no-alt-text", label: imageRule("no-alt-text").requirementText }] },
];

// Only shown when it applies: "All images checked" with an OK on every product would be noise.
const COVERAGE_GROUP = {
  heading: "Check coverage",
  rules: [{ id: "scan-incomplete" as const, label: imageRule("scan-incomplete").requirementText }],
};

// Rules that look at the extra images too. The main image is always in the first page of media, so only these
// can miss images when the scan is incomplete.
const EXTRA_IMAGE_RULES: ImageRuleId[] = [
  "extra-under-minimum",
  "extra-over-maximum",
  "extra-over-file-size",
  "too-many-extra-images",
];
const RULES_OVER_EXTRA_IMAGES: ImageRuleId[] = [...EXTRA_IMAGE_RULES, "no-alt-text"];

// Rules that need an image's width and height, or its file size. The shop can leave either out.
const DIMENSION_RULES: ImageRuleId[] = [
  "main-under-minimum",
  "main-over-maximum",
  "extra-under-minimum",
  "extra-over-maximum",
];
const FILE_SIZE_RULES: ImageRuleId[] = ["main-over-file-size", "extra-over-file-size"];
// Rules that need the pixel check. Framing covers the main image only; the other two cover every image.
const PIXEL_RULES_OVER_ALL_IMAGES: ImageRuleId[] = ["single-color-image", "no-border"];

// The detail's colour follows the status, like the icon. A passed rule's detail is only a fact, so it uses the
// quieter secondary colour. The status tokens are for light badges, so dark mode needs a lighter shade.
const DETAIL_CLASSES: Record<StatusIconVariant, string> = {
  success: "text-secondary dark:text-zinc-400",
  error: "text-error dark:text-red-400",
  warning: "text-warning dark:text-amber-300",
  "not-checked": "text-secondary dark:text-zinc-400",
};

/**
 * A rule with no issue has only passed if it saw every image it covers. It has not when the product has no images,
 * when the scan stopped before the last images, or (for size and file-size rules) when an image it covers had no
 * size or file size, or (for the image type rule) when the main image has no known Image type, or (for the pixel
 * rules) when an image it covers has no pixel facts. Main-image rules cover
 * only the first image; extra-image rules cover the rest. Same reasoning as `imageStatus`, so the checklist never shows
 * OK for something that was not checked. Only the checklist marks a missing Image type: most shop images have none, so
 * the product's badge would otherwise say Not checked for almost every product.
 */
function rowStatus(
  id: ImageRuleId,
  issues: ImageIssue[],
  images: ProductImage[],
  isScanIncomplete: boolean,
): StatusIconVariant {
  const issue = issues.find((candidate) => candidate.ruleId === id);
  if (issue) return issue.severity === "error" ? "error" : "warning";
  if (images.length === 0 && id !== "no-image") return "not-checked";
  if (isScanIncomplete && RULES_OVER_EXTRA_IMAGES.includes(id)) return "not-checked";
  const coveredImages = EXTRA_IMAGE_RULES.includes(id) ? images.slice(1) : images.slice(0, 1);
  if (DIMENSION_RULES.includes(id) && hasUnknownSize(coveredImages)) return "not-checked";
  if (FILE_SIZE_RULES.includes(id) && hasUnknownFileSize(coveredImages)) return "not-checked";
  if (id === "main-lifestyle-image" && hasUncheckedImageType(images[0])) return "not-checked";
  if (id === "product-framing" && (hasUncheckedPixels(images.slice(0, 1)) || hasNoFraming(images[0]))) {
    return "not-checked";
  }
  if (PIXEL_RULES_OVER_ALL_IMAGES.includes(id) && hasUncheckedPixels(images)) return "not-checked";
  return "success";
}

/** True when the main image was pixel checked but is a scene, so there was no background to measure framing against. */
function hasNoPlainBackground(main: ProductImage | undefined): boolean {
  return main?.pixels?.hasPlainBackground === false;
}

/** True when the main image was pixel checked but framing has no value: a scene, or nothing to measure. */
function hasNoFraming(main: ProductImage | undefined): boolean {
  return main?.pixels?.productShare === null;
}

/** "2 images" for the images that break a rule, or null when none does. */
function imageCount(breaking: ProductImage[]): string | null {
  return breaking.length > 0 ? countText(breaking.length, "image", "images") : null;
}

function countText(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

// Round up to the next 0.1 MB. Rounding to the nearest tenth would show 16,000,001 bytes as "16.0 MB"
// beside "File at most 16 MB".
function formatMegabytes(bytes: number): string {
  return `${(Math.ceil(bytes / 100_000) / 10).toFixed(1)} MB`;
}

/** The short text at the end of a row, e.g. the main image's size when it is too small. Null when there is none. */
function rowDetail(id: ImageRuleId, status: StatusIconVariant, images: ProductImage[]): string | null {
  if (id === "product-framing" && status === "not-checked" && hasNoPlainBackground(images[0])) {
    return "No plain background";
  }
  if (status === "not-checked") return "Not checked";
  const [main, ...extras] = images;
  const sized = extras.filter((image) => image.width !== null && image.height !== null);

  switch (id) {
    case "no-image":
      return images.length > 0 ? countText(images.length, "image", "images") : null;
    case "main-under-minimum":
    case "main-over-maximum":
      return status !== "success" && main?.width && main.height ? `${main.width} × ${main.height}` : null;
    case "main-over-file-size":
      return status !== "success" && main?.fileSize ? formatMegabytes(main.fileSize) : null;
    case "extra-under-minimum": {
      // Same as `imageIssues`: an image over the maximum is not also counted against the minimum.
      const count = sized.filter(
        (image) => image.width! * image.height! <= MAX_PIXELS && (image.width! < MIN_SIDE || image.height! < MIN_SIDE),
      ).length;
      return count > 0 ? `${countText(count, "image", "images")} too small` : null;
    }
    case "extra-over-maximum": {
      const count = sized.filter((image) => image.width! * image.height! > MAX_PIXELS).length;
      return count > 0 ? `${countText(count, "image", "images")} too large` : null;
    }
    case "extra-over-file-size": {
      const count = extras.filter((image) => image.fileSize !== null && image.fileSize > MAX_FILE_BYTES).length;
      return count > 0 ? `${countText(count, "file", "files")} too large` : null;
    }
    case "too-many-extra-images":
      return `${extras.length} of ${MAX_EXTRA_IMAGES}`;
    case "product-framing": {
      const share = main?.pixels?.productShare;
      return status !== "success" && typeof share === "number" ? `Fills ${Math.round(share * 100)}%` : null;
    }
    case "single-color-image":
      return imageCount(images.filter(isSingleColor));
    case "no-border":
      return imageCount(images.filter(hasBorder));
    case "no-alt-text": {
      const count = images.filter((image) => !image.altText?.trim()).length;
      return count > 0 ? `${count} missing` : null;
    }
    default:
      return null;
  }
}

type RequirementsPanelProps = {
  /** The product's issues from `imageIssues`, including `scan-incomplete` when it applies. */
  issues: ImageIssue[];
  images: ProductImage[];
  /** The "Fix" control shown on "Clearly shows the product" when the main image breaks it. */
  mainImageFix?: ReactNode;
};

export function RequirementsPanel({ issues, images, mainImageFix }: RequirementsPanelProps) {
  const isScanIncomplete = issues.some((issue) => issue.ruleId === "scan-incomplete");
  const withCoverage = isScanIncomplete ? [...GROUPS, COVERAGE_GROUP] : GROUPS;
  // With no extra images there is nothing for the extra-image rules to check, and an OK there would read as a pass.
  const groups = withCoverage
    .map((group) => ({
      heading: group.heading,
      rows: group.rules
        .filter((rule) => images.length > 1 || !EXTRA_IMAGE_RULES.includes(rule.id))
        .map((rule) => {
          const status = rowStatus(rule.id, issues, images, isScanIncomplete);
          return { ...rule, status, detail: rowDetail(rule.id, status, images) };
        }),
    }))
    .filter((group) => group.rows.length > 0);

  const rows = groups.flatMap((group) => group.rows);
  const metCount = rows.filter((row) => row.status === "success").length;

  return (
    <Card as="section" aria-labelledby="requirements-heading" className="flex flex-col gap-4 p-5">
      <div className="flex items-baseline justify-between gap-4">
        <div className="flex flex-col gap-0.5">
          <h2 id="requirements-heading" className="text-xl font-semibold text-primary dark:text-zinc-100">
            Requirements
          </h2>
          <p className="text-sm text-secondary dark:text-zinc-400">Google Merchant</p>
        </div>
        <p className="typography-label-sm whitespace-nowrap text-secondary dark:text-zinc-400">
          {metCount} of {rows.length} met
        </p>
      </div>
      {groups.map((group) => (
        <div key={group.heading} className="flex flex-col gap-2">
          <h3 className="typography-label-sm text-secondary dark:text-zinc-400">{group.heading}</h3>
          <ul role="list" className="flex flex-col gap-2">
            {group.rows.map((row) => (
              <li key={row.id} className="flex items-center gap-2.5">
                <StatusIcon variant={row.status} />
                <span className="min-w-0 flex-1 typography-caption-sm text-primary dark:text-zinc-100">
                  {row.label}
                </span>
                {row.detail && (
                  <span className={`typography-label-sm whitespace-nowrap ${DETAIL_CLASSES[row.status]}`}>
                    {row.detail}
                  </span>
                )}
                {row.id === "main-lifestyle-image" && row.status === "warning" && mainImageFix}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Card>
  );
}
