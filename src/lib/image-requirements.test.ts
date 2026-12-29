/** Checks the overview image rules against Google's published limits and this project's own no-image rule. */

import { expect, it } from "vitest";

import {
  hasUncheckedImageType,
  imageIssues,
  imagesWithIssues,
  issuesForImage,
  mainImageCandidates,
  type ImageIssueOptions,
} from "./image-requirements";
import type { ProductImage } from "./product";

// Google, https://support.google.com/merchants/answer/12159030 :
// "at least 500 x 500 pixels" (enforcement 31 January 2027; the overview flags it now),
// and "Images cannot be larger than 64 megapixels or 16 MB in file size."
// 64 megapixels is read as 64,000,000 pixels. 16 MB is read as 16,000,000 bytes,
// the smaller reading, because Google does not say 1000 versus 1024.
// "Include up to 10 additional images": https://support.google.com/merchants/answer/6324370
// No image is this project's rule: a product with no image_link is an error.
// Image types are the option names of Instant's "Image type" field. "Packshot" and "On model studio" show the product
// alone; "Lifestyle" and "On model lifestyle" show it in a scene. Any other name is the catalog's own.

function picture(
  id: string,
  width: number | null,
  height: number | null,
  fileSize: number | null = null,
  altText: string | null = "Red shoe",
): ProductImage {
  return { id, url: `https://cdn.example/${id}.jpg`, altText, width, height, fileSize, imageType: null };
}

function typed(id: string, imageType: string | null): ProductImage {
  return { ...picture(id, 500, 500), imageType };
}

function ruleIds(images: ProductImage[], options?: ImageIssueOptions) {
  return imageIssues(images, options).map((issue) => issue.ruleId);
}

it("flags a product with no images", () => {
  expect(ruleIds([])).toEqual(["no-image"]);
});

it("flags a main image under 500 px on one side and accepts exactly 500×500", () => {
  expect(ruleIds([picture("narrow", 499, 500)])).toContain("main-under-minimum");
  expect(ruleIds([picture("short", 500, 499)])).toContain("main-under-minimum");
  expect(ruleIds([picture("square", 500, 500)])).not.toContain("main-under-minimum");
});

it("flags a main image over 64,000,000 pixels and accepts exactly that count", () => {
  expect(ruleIds([picture("over", 8000, 8001)])).toContain("main-over-maximum");
  expect(ruleIds([picture("exact", 8000, 8000)])).not.toContain("main-over-maximum");
});

it("flags a main file over 16,000,000 bytes and accepts exactly that size", () => {
  expect(ruleIds([picture("over", 500, 500, 16_000_001)])).toContain("main-over-file-size");
  expect(ruleIds([picture("exact", 500, 500, 16_000_000)])).not.toContain("main-over-file-size");
  expect(ruleIds([picture("unknown", 500, 500, null)])).not.toContain("main-over-file-size");
});

it("flags one extra image under 500 px on one side, once, and not as the main image", () => {
  const ids = ruleIds([picture("main", 500, 500), picture("narrow", 499, 500), picture("also", 400, 400)]);

  expect(ids).toEqual(["extra-under-minimum"]);
});

it("accepts an extra image of exactly 500×500 and exactly 64,000,000 pixels", () => {
  const images = [picture("main", 500, 500), picture("extra", 8000, 8000)];

  expect(ruleIds(images)).not.toContain("extra-under-minimum");
  expect(ruleIds(images)).not.toContain("extra-over-maximum");
});

it("flags an extra image over 64,000,000 pixels and does not also flag it as too small", () => {
  const ids = ruleIds([picture("main", 500, 500), picture("huge", 1, 64_000_001)]);

  expect(ids).toEqual(["extra-over-maximum"]);
});

it("flags an extra file over 16,000,000 bytes", () => {
  const ids = ruleIds([picture("main", 500, 500), picture("big", 500, 500, 16_000_001)]);

  expect(ids).toEqual(["extra-over-file-size"]);
});

it("flags 11 extra images and accepts 10", () => {
  const main = picture("main", 500, 500);
  const extra = (count: number) => Array.from({ length: count }, (_, index) => picture(`e${index}`, 500, 500));

  expect(ruleIds([main, ...extra(10)])).not.toContain("too-many-extra-images");
  expect(ruleIds([main, ...extra(11)])).toContain("too-many-extra-images");
});

it("flags a missing or blank alt and accepts text", () => {
  expect(ruleIds([picture("none", 500, 500, null, null)])).toContain("no-alt-text");
  expect(ruleIds([picture("blank", 500, 500, null, "  ")])).toContain("no-alt-text");
  expect(ruleIds([picture("ok", 500, 500, null, "Red shoe")])).not.toContain("no-alt-text");
  expect(ruleIds([picture("ok", 500, 500), picture("blank", 500, 500, null, null)])).toContain("no-alt-text");
});

it("flags an incomplete image scan only when Shopify has another page", () => {
  const images = [picture("main", 500, 500)];

  expect(ruleIds(images, { mediaHasNextPage: true })).toEqual(["scan-incomplete"]);
  expect(ruleIds(images, { mediaHasNextPage: false })).toEqual([]);
});

it("skips size rules when either side is missing, and still checks alt text", () => {
  expect(ruleIds([picture("no-width", null, 100, null, "Red shoe")])).toEqual([]);
  expect(ruleIds([picture("no-height", 100, null, null, null)])).toEqual(["no-alt-text"]);
  expect(ruleIds([picture("main", 500, 500), picture("unknown", null, null)])).toEqual([]);
  expect(ruleIds([picture("main", 500, 500), picture("unknown", null, null), picture("narrow", 499, 500)])).toEqual([
    "extra-under-minimum",
  ]);
});

it("lists errors before attention", () => {
  expect(ruleIds([picture("main", 499, 500, 16_000_001, null)])).toEqual([
    "main-under-minimum",
    "main-over-file-size",
    "no-alt-text",
  ]);
});

it("checks one image with the main rules at position 0 and the extra rules after that", () => {
  const small = picture("small", 499, 500);
  const huge = picture("huge", 1, 64_000_001, 16_000_001, null);

  expect(issuesForImage(small, 0).map((issue) => issue.ruleId)).toEqual(["main-under-minimum"]);
  expect(issuesForImage(small, 1).map((issue) => issue.ruleId)).toEqual(["extra-under-minimum"]);
  expect(issuesForImage(huge, 1).map((issue) => issue.ruleId)).toEqual([
    "extra-over-maximum",
    "extra-over-file-size",
    "no-alt-text",
  ]);
  expect(issuesForImage(picture("huge-main", 8000, 8001), 0).map((issue) => issue.ruleId)).toEqual([
    "main-over-maximum",
  ]);
  expect(issuesForImage(picture("exact", 8000, 8000), 0).map((issue) => issue.ruleId)).toEqual([]);
  expect(issuesForImage(picture("big-file", 500, 500, 16_000_001), 0).map((issue) => issue.ruleId)).toEqual([
    "main-over-file-size",
  ]);
  expect(issuesForImage(picture("unknown", null, null), 0)).toEqual([]);
});

it("counts images that break a rule on their own", () => {
  const good = picture("good", 500, 500);
  const bad = picture("bad", 499, 500);

  expect(imagesWithIssues([])).toBe(0);
  expect(imagesWithIssues([good, good])).toBe(0);
  expect(imagesWithIssues([bad, good])).toBe(1);
});

it("flags a main image whose Image type is a lifestyle type, and no other type", () => {
  for (const type of ["Lifestyle", "On model lifestyle"]) {
    expect(ruleIds([typed("main", type)])).toEqual(["main-lifestyle-image"]);
    expect(issuesForImage(typed("main", type), 0).map((issue) => issue.ruleId)).toEqual(["main-lifestyle-image"]);
  }
  for (const type of ["Packshot", "On model studio", "Detail", null]) {
    expect(ruleIds([typed("main", type)])).toEqual([]);
    expect(issuesForImage(typed("main", type), 0)).toEqual([]);
  }
});

it("accepts a lifestyle type on an extra image", () => {
  expect(ruleIds([typed("main", "Packshot"), typed("extra", "Lifestyle")])).toEqual([]);
  expect(issuesForImage(typed("extra", "Lifestyle"), 1)).toEqual([]);
});

it("offers only later images that show the product alone as a new main image", () => {
  const images = [
    typed("main", "Packshot"),
    typed("lifestyle", "Lifestyle"),
    typed("packshot", "Packshot"),
    typed("model-lifestyle", "On model lifestyle"),
    typed("studio", "On model studio"),
    typed("own-type", "Detail"),
    typed("no-type", null),
  ];

  expect(mainImageCandidates(images).map((image) => image.id)).toEqual(["packshot", "studio"]);
});

it("treats a missing or unknown Image type as unchecked", () => {
  expect(hasUncheckedImageType(typed("no-type", null))).toBe(true);
  expect(hasUncheckedImageType(typed("own-type", "Detail"))).toBe(true);
  expect(hasUncheckedImageType(typed("packshot", "Packshot"))).toBe(false);
  expect(hasUncheckedImageType(typed("lifestyle", "Lifestyle"))).toBe(false);
});

it("flags a single-color image in any position, and skips images that were not checked", () => {
  const swatch = { ...picture("swatch", 500, 500), isSingleColor: true };
  const checked = { ...picture("checked", 500, 500), isSingleColor: false };
  const unchecked = picture("unchecked", 500, 500);

  expect(ruleIds([swatch])).toEqual(["single-color-image"]);
  expect(ruleIds([checked, swatch])).toEqual(["single-color-image"]);
  expect(ruleIds([checked, unchecked])).toEqual([]);
  expect(issuesForImage(swatch, 1).map((issue) => issue.ruleId)).toEqual(["single-color-image"]);
  expect(issuesForImage(checked, 1)).toEqual([]);
  expect(issuesForImage(unchecked, 1)).toEqual([]);
});
