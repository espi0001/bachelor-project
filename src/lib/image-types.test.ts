/** Checks which generate-dialog image types a Shopify taxonomy category gets. */

import { expect, it } from "vitest";

import { imageTypesForCategory, isImageType } from "./image-types";

// This project's rule: Apparel & Accessories is gid://shopify/TaxonomyCategory/aa, and a subcategory adds "-".
// On-model is only for those. Upscale is never in this list.

const APPAREL = "gid://shopify/TaxonomyCategory/aa";

it("offers on-model only for the apparel category and its subcategories", () => {
  expect(imageTypesForCategory(APPAREL)).toEqual(["packshot", "onModel", "lifestyleImage"]);
  expect(imageTypesForCategory(`${APPAREL}-2-17-1`)).toEqual(["packshot", "onModel", "lifestyleImage"]);
  expect(imageTypesForCategory(null)).toEqual(["packshot", "lifestyleImage"]);
  expect(imageTypesForCategory("gid://shopify/TaxonomyCategory/ab")).toEqual(["packshot", "lifestyleImage"]);
  expect(imageTypesForCategory(`xx${APPAREL}-`)).toEqual(["packshot", "lifestyleImage"]);
});

it("recognises a saved image type id", () => {
  expect(isImageType("packshot")).toBe(true);
  expect(isImageType("upscale")).toBe(true);
  expect(isImageType("on-model")).toBe(false);
});
