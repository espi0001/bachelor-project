/**
 * Single catalog of product-image rules for the overview checker and the product page.
 * Thresholds and issue texts live here so they do not drift between screens.
 */

export type RuleSeverity = "error" | "attention" | "not_checked";

export type ImageRuleId =
  | "no-image"
  | "main-under-minimum"
  | "main-over-maximum"
  | "main-over-file-size"
  | "extra-under-minimum"
  | "extra-over-maximum"
  | "extra-over-file-size"
  | "too-many-extra-images"
  | "no-alt-text"
  | "scan-incomplete"
  | "size-unknown"
  | "file-size-unknown"
  | "eu-ai-metadata-generated"
  | "no-border"
  | "promotional-overlay"
  | "watermark"
  | "added-logo"
  | "barcode"
  | "placeholder-image"
  | "single-color-image"
  | "product-framing"
  | "image-per-variant"
  | "one-variant-per-image"
  | "upscaled-image"
  | "main-lifestyle-image"
  | "main-not-exact-item"
  | "main-not-product-focused"
  | "unrelated-products"
  | "lifestyle-image-format";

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
    /** File size of the uploaded file, in bytes. */
    maxBytes?: number;
    maxCount?: number;
    /** Largest standard deviation of R, G or B an image may have and still count as one flat colour. */
    maxColorSpread?: number;
    /** The product's longest side as a share of the image's side. */
    minShare?: number;
    maxShare?: number;
  };
};

const LAST_CHECKED = "2026-12-04";

const GOOGLE_IMAGE_LINK_URL = "https://support.google.com/merchants/answer/6324350";
const GOOGLE_ADDITIONAL_IMAGE_LINK_URL = "https://support.google.com/merchants/answer/6324370";

/**
 * Google's limit of 16 MB, read as 16,000,000 bytes: Google does not say whether it means 1000 or 1024, and the
 * smaller number never lets a file through that Google might reject.
 */
const MAX_FILE_BYTES = 16_000_000;

/**
 * For rules that need a person, or an AI, to look at the image. The product data cannot answer them, so they stay
 * `not_checked`: kept in the catalog with their source, but never counted or shown as passed.
 */
const NEEDS_VISUAL_CHECK = "Needs a visual check, so the overview does not check it.";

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
    issueText: "Main image under 500×500",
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
  "main-over-file-size": {
    id: "main-over-file-size",
    severity: "attention",
    issueText: "Main image file over 16 MB",
    requirementText: "Main image file at most 16 MB",
    // A warning, not an error: Shopify's CDN may send Google a smaller, re-encoded copy instead of the upload, and
    // Shopify itself does not accept uploads over 20 MB, so only files between 16 and 20 MB can trigger this.
    consequence:
      "Google does not accept image files over 16 MB. The size is that of the uploaded file; Shopify may send Google a smaller copy.",
    sourceUrl: GOOGLE_IMAGE_LINK_URL,
    sourceQuote: "No image file larger than 16MB",
    lastChecked: LAST_CHECKED,
    thresholds: { maxBytes: MAX_FILE_BYTES },
  },
  "extra-under-minimum": {
    id: "extra-under-minimum",
    severity: "attention",
    issueText: "Extra image under 500×500",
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
  "extra-over-file-size": {
    id: "extra-over-file-size",
    severity: "attention",
    issueText: "Extra image file over 16 MB",
    requirementText: "Extra image files at most 16 MB",
    consequence:
      "Google does not accept image files over 16 MB. The size is that of the uploaded file; Shopify may send Google a smaller copy.",
    sourceUrl: GOOGLE_IMAGE_LINK_URL,
    sourceQuote: "No image file larger than 16MB",
    lastChecked: LAST_CHECKED,
    thresholds: { maxBytes: MAX_FILE_BYTES },
  },
  "too-many-extra-images": {
    id: "too-many-extra-images",
    severity: "attention",
    issueText: "More than 10 extra images",
    requirementText: "At most 10 extra images",
    consequence: "Google takes up to 10 additional images per product. Images after the tenth may not be used.",
    sourceUrl: GOOGLE_ADDITIONAL_IMAGE_LINK_URL,
    sourceQuote: "Include up to 10 additional images",
    lastChecked: LAST_CHECKED,
    thresholds: { maxCount: 10 },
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
      "Instant has no width or height for this image (Shopify gives none for images it does not host), so the size rules could not be checked for it.",
    sourceUrl: "https://shopify.dev/docs/api/admin-graphql/latest/objects/Image",
    sourceQuote: "Returns null if the image isn't hosted by Shopify.",
    lastChecked: LAST_CHECKED,
  },
  "file-size-unknown": {
    id: "file-size-unknown",
    severity: "not_checked",
    issueText: "File size unknown",
    requirementText: "Every image has a known file size",
    consequence: "Instant has no file size for this image, so the file-size rules could not be checked for it.",
    sourceUrl: "https://shopify.dev/docs/api/admin-graphql/latest/objects/MediaImageOriginalSource",
    sourceQuote: "The size of the original file in bytes.",
    lastChecked: LAST_CHECKED,
  },
  "eu-ai-metadata-generated": {
    id: "eu-ai-metadata-generated",
    severity: "not_checked",
    issueText: "Generated image metadata not verified",
    requirementText: "Generated images carry AI metadata",
    // Only images this app generates: the app writes the tag itself before saving (src/lib/generated-image.ts),
    // so there is nothing to check afterwards. The store's own images are not checked for it.
    consequence:
      "Images this app generates get the IPTC DigitalSourceType tag when they are saved. Shopify may strip it when the image reaches the shop.",
    sourceUrl: GOOGLE_IMAGE_LINK_URL,
    sourceQuote:
      "All images created using generative AI must contain meta data indicating that the image was AI-generated (for example, the IPTC DigitalSourceType TrainedAlgorithmicMedia metadata tag).",
    lastChecked: LAST_CHECKED,
  },
  "no-border": {
    id: "no-border",
    // A warning, not an error: the pixel check finds a border by a rule of thumb, and it cannot tell a white border on a
    // white packshot from empty space around the product.
    severity: "attention",
    issueText: "Image has a border",
    requirementText: "No border around the image",
    consequence:
      "Google disapproves the product. Found by the pixel check, which looks for a band of one colour along all four edges, so a white border on a white background is not found.",
    sourceUrl: GOOGLE_IMAGE_LINK_URL,
    sourceQuote: "Don't use an image with a border.",
    lastChecked: "2026-12-11",
  },
  "promotional-overlay": {
    id: "promotional-overlay",
    severity: "not_checked",
    issueText: "Promotional text not checked",
    requirementText: "No promotional text, prices or calls to action on the image",
    consequence: `Google disapproves the product. ${NEEDS_VISUAL_CHECK}`,
    sourceUrl: GOOGLE_IMAGE_LINK_URL,
    sourceQuote: "Don’t use an image that contains promotional elements or overlays",
    lastChecked: LAST_CHECKED,
  },
  watermark: {
    id: "watermark",
    severity: "not_checked",
    issueText: "Watermark not checked",
    requirementText: "No watermarks or overlays",
    consequence: `Google disapproves the product. ${NEEDS_VISUAL_CHECK}`,
    sourceUrl: GOOGLE_IMAGE_LINK_URL,
    sourceQuote: "Overlays and watermarks",
    lastChecked: LAST_CHECKED,
  },
  "added-logo": {
    id: "added-logo",
    severity: "not_checked",
    issueText: "Added logo not checked",
    requirementText: "No added brand, manufacturer or retailer logos",
    consequence: `Google disapproves the product, unless the logo is part of the product. ${NEEDS_VISUAL_CHECK}`,
    sourceUrl: GOOGLE_IMAGE_LINK_URL,
    sourceQuote: "Added brand, manufacturer, or retailer names and logos",
    lastChecked: LAST_CHECKED,
  },
  barcode: {
    id: "barcode",
    severity: "not_checked",
    issueText: "Barcode not checked",
    requirementText: "No barcodes or tracking codes",
    consequence: `Google disapproves the product. ${NEEDS_VISUAL_CHECK}`,
    sourceUrl: GOOGLE_IMAGE_LINK_URL,
    sourceQuote: "Barcodes and tracking codes",
    lastChecked: LAST_CHECKED,
  },
  "placeholder-image": {
    id: "placeholder-image",
    severity: "not_checked",
    issueText: "Placeholder image not checked",
    requirementText: "The image shows the product, not a placeholder",
    consequence: `Google disapproves the product. ${NEEDS_VISUAL_CHECK}`,
    sourceUrl: GOOGLE_IMAGE_LINK_URL,
    sourceQuote: "Don’t use a placeholder, generic image, or graphic that doesn't show your product",
    lastChecked: LAST_CHECKED,
  },
  "single-color-image": {
    id: "single-color-image",
    severity: "error",
    issueText: "Image is a single colour",
    requirementText: "The image is not a single square of colour",
    consequence:
      "Google disapproves the product, except in some paint categories. Found by the pixel check: the image has almost no variation in colour.",
    sourceUrl: GOOGLE_IMAGE_LINK_URL,
    sourceQuote: "Don't use a single-color image that is only a square of color.",
    lastChecked: "2026-12-11",
    // In the test 11/12 single-colour images measured 0–3.5 (3.5 with added noise) and real product images 41 or more.
    thresholds: { maxColorSpread: 8 },
  },
  "product-framing": {
    id: "product-framing",
    severity: "attention",
    issueText: "Product doesn't fill 75–90% of the main image",
    requirementText: "The product fills 75–90% of the main image",
    // Google does not say how "75%" is measured. Read as the product's longest side, like the packshots the app
    // generates (BA-203): measured as area, every real image in the test 11/12 was below 75%.
    consequence:
      "A Google recommendation, not a requirement. Measured by the pixel check as the product's width or height against the image's, whichever is larger, and only on a plain background: in a scene the product cannot be told from the background.",
    sourceUrl: GOOGLE_IMAGE_LINK_URL,
    sourceQuote:
      "Frame your product in the image space so that it takes up no less than 75%, but not more than 90%, of the full image.",
    lastChecked: "2026-12-11",
    thresholds: { minShare: 0.75, maxShare: 0.9 },
  },
  "image-per-variant": {
    id: "image-per-variant",
    severity: "not_checked",
    issueText: "Variant images not checked",
    requirementText: "Each variant has its own image",
    // Not read yet: each variant's image would need extra requests to Instant for every product, so it is left out
    // for now.
    consequence: "A Google recommendation, not a requirement. Not checked: it needs each variant's image.",
    sourceUrl: GOOGLE_IMAGE_LINK_URL,
    sourceQuote: "Submit a unique image that represents the distinguishing details of each variant",
    lastChecked: LAST_CHECKED,
  },
  "one-variant-per-image": {
    id: "one-variant-per-image",
    severity: "not_checked",
    issueText: "Variants per image not checked",
    requirementText: "Each image shows only one variant",
    consequence: `A Google recommendation, not a requirement. ${NEEDS_VISUAL_CHECK}`,
    sourceUrl: GOOGLE_IMAGE_LINK_URL,
    sourceQuote: "Show only one variant per image",
    lastChecked: LAST_CHECKED,
  },
  "upscaled-image": {
    id: "upscaled-image",
    severity: "not_checked",
    issueText: "Upscaling not checked",
    requirementText: "Images are not thumbnails or scaled up",
    consequence: `A Google recommendation, not a requirement. Scaled-up images look blurry. ${NEEDS_VISUAL_CHECK}`,
    sourceUrl: "https://support.google.com/merchants/answer/12159030",
    sourceQuote: "Avoid submitting thumbnails or scaling images.",
    lastChecked: LAST_CHECKED,
  },
  "main-lifestyle-image": {
    id: "main-lifestyle-image",
    severity: "attention",
    issueText: "Main image doesn't clearly show the product",
    requirementText: "Main image clearly shows the product",
    // A stand-in for the two visual rules below: it reads the merchant's own "Image type" in Instant, not the image.
    // A warning, not an error, because Google does not forbid a lifestyle main image by name.
    consequence:
      "Google disapproves a main image that is not focused on the product. Based on the image's Image type in Instant, not on what the image shows.",
    sourceUrl: GOOGLE_IMAGE_LINK_URL,
    sourceQuote: "Your primary image must clearly display the exact item being sold.",
    lastChecked: "2026-12-10",
  },
  "main-not-exact-item": {
    id: "main-not-exact-item",
    severity: "not_checked",
    issueText: "Main image subject not checked",
    requirementText: "Main image shows the exact item being sold",
    consequence: `Google disapproves the product. ${NEEDS_VISUAL_CHECK}`,
    sourceUrl: GOOGLE_IMAGE_LINK_URL,
    sourceQuote: "Your primary image must clearly display the exact item being sold.",
    lastChecked: "2026-12-10",
  },
  "main-not-product-focused": {
    id: "main-not-product-focused",
    severity: "not_checked",
    issueText: "Main image focus not checked",
    requirementText: "Main image is focused on the product alone",
    // Google does not forbid a lifestyle image as the main image by name, but a busy scene risks breaking this rule.
    consequence: `Google disapproves the product. ${NEEDS_VISUAL_CHECK}`,
    sourceUrl: GOOGLE_IMAGE_LINK_URL,
    sourceQuote: "Keep your main image focused solely on the product itself.",
    lastChecked: "2026-12-10",
  },
  "unrelated-products": {
    id: "unrelated-products",
    severity: "not_checked",
    issueText: "Other products in the image not checked",
    requirementText: "Main image shows no products that are not sold with it",
    consequence: `Google disapproves the product. ${NEEDS_VISUAL_CHECK}`,
    sourceUrl: GOOGLE_IMAGE_LINK_URL,
    sourceQuote: "Don't include any product that's not sold together with the main product.",
    lastChecked: "2026-12-10",
  },
  "lifestyle-image-format": {
    id: "lifestyle-image-format",
    severity: "not_checked",
    issueText: "Lifestyle image format not checked",
    requirementText: "Lifestyle images at least 600 × 600 px, aspect ratio between 2:1 and 2:3",
    // lifestyle_image_link is optional, and the app does not know if Instant or Shopify sends it to Google at all.
    // Until it does, flagging these would give the merchant a warning they cannot act on.
    consequence:
      "Optional attribute, shown only in free listings. Not checked: it is unknown whether the shop's feed sends lifestyle_image_link.",
    sourceUrl: "https://support.google.com/merchants/answer/9103186",
    sourceQuote:
      "Use an image with a minimum resolution of 600 x 600 pixels and an aspect ratio between 2:1 and 2:3.",
    lastChecked: "2026-12-10",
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
