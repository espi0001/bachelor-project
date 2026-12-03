/**
 * Single catalog of product-image rules for the overview checker and the product page.
 * Thresholds and issue texts live here so they do not drift between screens.
 */

export type RuleSeverity = "error" | "attention" | "not_checked";

export type ImageRuleId =
  | "no-image"
  | "main-under-minimum"
  | "main-over-maximum"
  | "extra-under-minimum"
  | "extra-over-maximum"
  | "no-alt-text"
  | "scan-incomplete"
  | "size-unknown"
  | "eu-ai-metadata-existing"
  | "eu-ai-metadata-generated";

export type ImageRule = {
  id: ImageRuleId;
  severity: RuleSeverity;
  issueText: string;
  /** The rule worded as a requirement, so it reads right whether it passes or fails. */
  requirementText: string;
  consequence: string;
  sourceUrl: string;
  sourceQuote: string;
  lastChecked: string;
  thresholds?: {
    minSide?: number;
    maxPixels?: number;
  };
};

const LAST_CHECKED = "2026-11-30";

export const IMAGE_RULES: Record<ImageRuleId, ImageRule> = {
  "no-image": {
    id: "no-image",
    severity: "error",
    issueText: "No image",
    requirementText: "At least one image",
    consequence: "Google disapproves the product when image_link is missing.",
    sourceUrl: "https://support.google.com/merchants/answer/6324350",
    sourceQuote: "Required for each product",
    lastChecked: LAST_CHECKED,
  },
  "main-under-minimum": {
    id: "main-under-minimum",
    severity: "error",
    issueText: "Main image under 500×500, enforced from 31 January 2027",
    requirementText: "Main image at least 500 × 500 px",
    consequence:
      "Google disapproves the product when the main image is under 500×500. Enforcement starts 31 January 2027; the overview flags it now.",
    sourceUrl: "https://support.google.com/merchants/answer/12159030",
    sourceQuote:
      "We recently announced new image size requirements of at least 500 x 500 pixels for all product images. Enforcement of the new requirements will begin January 31, 2027.",
    lastChecked: LAST_CHECKED,
    thresholds: { minSide: 500 },
  },
  "main-over-maximum": {
    id: "main-over-maximum",
    severity: "error",
    issueText: "Main image over 64 megapixels",
    requirementText: "Main image at most 64 megapixels",
    consequence: "Google rejects images larger than 64 megapixels.",
    sourceUrl: "https://support.google.com/merchants/answer/12159030",
    sourceQuote: "Images cannot be larger than 64 megapixels or 16 MB in file size.",
    lastChecked: LAST_CHECKED,
    thresholds: { maxPixels: 64_000_000 },
  },
  "extra-under-minimum": {
    id: "extra-under-minimum",
    severity: "attention",
    issueText: "Extra image under 500×500, not shown from 31 January 2027",
    requirementText: "Extra images at least 500 × 500 px",
    consequence:
      "The product stays approved. Google does not show an additional image under 500×500 once that size is enforced on 31 January 2027.",
    sourceUrl: "https://support.google.com/merchants/answer/6324370",
    sourceQuote:
      "If you include images that are under the minimum size requirements, your product won’t be disapproved, but your images won’t be shown.",
    lastChecked: LAST_CHECKED,
    thresholds: { minSide: 500 },
  },
  "extra-over-maximum": {
    id: "extra-over-maximum",
    severity: "attention",
    issueText: "Extra image over 64 megapixels",
    requirementText: "Extra images at most 64 megapixels",
    consequence: "The product stays approved; that additional image is not usable on Google.",
    sourceUrl: "https://support.google.com/merchants/answer/6324350",
    sourceQuote: "No image larger than 64 megapixels",
    lastChecked: LAST_CHECKED,
    thresholds: { maxPixels: 64_000_000 },
  },
  "no-alt-text": {
    id: "no-alt-text",
    severity: "attention",
    issueText: "No alt text",
    requirementText: "All images have alt text",
    consequence: "Fails WCAG 1.1.1; not a Google Merchant disapproval by itself.",
    sourceUrl: "https://www.w3.org/TR/WCAG22/#non-text-content",
    sourceQuote:
      "All non-text content that is presented to the user has a text alternative that serves the equivalent purpose, except for the situations listed below.",
    lastChecked: LAST_CHECKED,
  },
  "scan-incomplete": {
    id: "scan-incomplete",
    severity: "attention",
    issueText: "Image scan incomplete (more media not fetched)",
    requirementText: "All images checked",
    consequence:
      "The overview list only fetches one media page per product because of GraphQL cost limits; later media were not checked.",
    sourceUrl: "https://shopify.dev/docs/api/usage/limits",
    sourceQuote: "Optimize your code to only get the data that your app requires.",
    lastChecked: LAST_CHECKED,
  },
  "size-unknown": {
    id: "size-unknown",
    severity: "not_checked",
    issueText: "Image size unknown",
    requirementText: "Every image has a known size",
    consequence:
      "Shopify gives no width or height for images it does not host, so the size rules could not be checked for that image.",
    sourceUrl: "https://shopify.dev/docs/api/admin-graphql/latest/objects/Image",
    sourceQuote: "Returns null if the image isn't hosted by Shopify.",
    lastChecked: LAST_CHECKED,
  },
  "eu-ai-metadata-existing": {
    id: "eu-ai-metadata-existing",
    severity: "not_checked",
    issueText: "Existing AI image metadata not checked",
    requirementText: "AI images carry AI metadata",
    consequence: "EU AI Act art. 50 / IPTC labeling for shop images is not counted on the overview yet.",
    sourceUrl: "https://support.google.com/merchants/answer/6324350",
    sourceQuote:
      "All images created using generative AI must contain meta data indicating that the image was AI-generated (for example, the IPTC DigitalSourceType TrainedAlgorithmicMedia metadata tag).",
    lastChecked: LAST_CHECKED,
  },
  "eu-ai-metadata-generated": {
    id: "eu-ai-metadata-generated",
    severity: "not_checked",
    issueText: "Generated image metadata not verified",
    requirementText: "Generated images keep AI metadata",
    consequence: "Images this app generates must keep DigitalSourceType; that check runs on generation, not on this overview.",
    sourceUrl: "https://support.google.com/merchants/answer/6324350",
    sourceQuote:
      "Don't remove embedded metadata tags such as the IPTC DigitalSourceType property from images created using generative AI tools, for example Product Studio.",
    lastChecked: LAST_CHECKED,
  },
};

/** Returns one catalog rule by id. */
export function imageRule(id: ImageRuleId): ImageRule {
  return IMAGE_RULES[id];
}

/** Rules the overview checker can raise today (excludes not_checked). */
export function activeImageRules(): ImageRule[] {
  return Object.values(IMAGE_RULES).filter((rule) => rule.severity !== "not_checked");
}

/** Every catalog entry, including rules not counted on the overview. */
export function allImageRules(): ImageRule[] {
  return Object.values(IMAGE_RULES);
}
