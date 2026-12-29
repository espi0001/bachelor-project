/** Checks the product-list filters against this project's status names and image-rule ids. */

import { expect, it } from "vitest";

import type { ImageIssue } from "./image-requirements";
import {
  hasProductFilters,
  matchesImageStatus,
  matchesIssue,
  matchesProductFilters,
  matchesShopStatus,
} from "./product-filters";

// No external spec. Shop status words map to Shopify's ACTIVE, DRAFT, ARCHIVED, and UNLISTED.
// Issue kinds match catalog rule ids, so a reworded sentence does not change the filter.

function issue(ruleId: ImageIssue["ruleId"], severity: ImageIssue["severity"]): ImageIssue {
  return { ruleId, severity, text: "ignored" };
}

const clean = {
  status: "ACTIVE" as const,
  issues: [] as ImageIssue[],
  imageStatus: "OK" as const,
};

it("matches a shop status only to itself, and any to every shop status", () => {
  expect(matchesShopStatus("ACTIVE", "active")).toBe(true);
  expect(matchesShopStatus("DRAFT", "active")).toBe(false);
  expect(matchesShopStatus("ARCHIVED", "all")).toBe(true);
  expect(matchesShopStatus("UNLISTED", "unlisted")).toBe(true);
});

it("matches image status, without treating attention as must fix", () => {
  const both = {
    issues: [issue("main-under-minimum", "error"), issue("no-alt-text", "attention")],
    imageStatus: "Must fix" as const,
  };
  const attention = {
    issues: [issue("no-alt-text", "attention")],
    imageStatus: "Needs attention" as const,
  };

  expect(matchesImageStatus(both, "all")).toBe(true);
  expect(matchesImageStatus(both, "mustFix")).toBe(true);
  expect(matchesImageStatus(both, "needsAttention")).toBe(true);
  expect(matchesImageStatus(both, "ok")).toBe(false);
  expect(matchesImageStatus(attention, "mustFix")).toBe(false);
  expect(matchesImageStatus(clean, "ok")).toBe(true);
  expect(matchesImageStatus({ issues: [], imageStatus: "Not checked" }, "notChecked")).toBe(true);
  expect(matchesImageStatus({ issues: [], imageStatus: "Not checked" }, "ok")).toBe(false);
  expect(matchesImageStatus(clean, "notChecked")).toBe(false);
  expect(matchesImageStatus({ issues: [], imageStatus: "Not fully checked" }, "notFullyChecked")).toBe(true);
  expect(matchesImageStatus(clean, "notFullyChecked")).toBe(false);
  expect(matchesImageStatus({ issues: [issue("no-image", "error")], imageStatus: "Must fix" }, "needsAttention")).toBe(
    false,
  );
});

it("matches an issue kind on the rule id", () => {
  const small = [issue("extra-under-minimum", "attention")];

  expect(matchesIssue(small, "all")).toBe(true);
  expect(matchesIssue(small, "tooSmall")).toBe(true);
  expect(matchesIssue([issue("main-under-minimum", "error")], "tooSmall")).toBe(true);
  expect(matchesIssue([issue("main-over-maximum", "error")], "tooLarge")).toBe(true);
  expect(matchesIssue([issue("extra-over-maximum", "attention")], "tooLarge")).toBe(true);
  expect(matchesIssue(small, "tooLarge")).toBe(false);
  expect(matchesIssue([issue("main-over-file-size", "attention")], "fileTooLarge")).toBe(true);
  expect(matchesIssue([issue("extra-over-file-size", "attention")], "fileTooLarge")).toBe(true);
  expect(matchesIssue([issue("extra-under-minimum", "attention"), issue("no-alt-text", "attention")], "tooSmall")).toBe(
    true,
  );
  expect(matchesIssue([issue("no-image", "error")], "noImage")).toBe(true);
  expect(matchesIssue([issue("no-alt-text", "attention")], "noAltText")).toBe(true);
  expect(matchesIssue([issue("main-lifestyle-image", "attention")], "mainImageUnclear")).toBe(true);
  expect(matchesIssue([issue("single-color-image", "attention")], "singleColor")).toBe(true);
});

it("requires every filter to match", () => {
  const failingStatus = {
    imageStatus: "ok" as const,
    issue: "all" as const,
    shopStatus: "draft" as const,
  };

  expect(
    matchesProductFilters(clean, {
      imageStatus: "all",
      issue: "all",
      shopStatus: "all",
    }),
  ).toBe(true);
  expect(matchesProductFilters(clean, failingStatus)).toBe(false);
  expect(
    matchesProductFilters(clean, {
      imageStatus: "mustFix",
      issue: "all",
      shopStatus: "active",
    }),
  ).toBe(false);
  expect(hasProductFilters({ imageStatus: "all", issue: "all", shopStatus: "all" })).toBe(false);
  expect(hasProductFilters(failingStatus)).toBe(true);
});
