/** Checks the product-list filters against this project's status names and image-rule ids. */

import { expect, it } from "vitest";

import type { ImageIssue } from "./image-requirements";
import { hasProductFilters, matchesIssueType, matchesIssues, matchesProductFilters, matchesStatus } from "./product-filters";

// No external spec. Status words map to Shopify's ACTIVE, DRAFT, ARCHIVED, and UNLISTED.
// Issue kinds match catalog rule ids, so a reworded sentence does not change the filter.

function issue(ruleId: ImageIssue["ruleId"], severity: ImageIssue["severity"]): ImageIssue {
  return { ruleId, severity, text: "ignored" };
}

const clean = { status: "ACTIVE" as const, issues: [] as ImageIssue[] };

it("matches a status only to itself, and all to every status", () => {
  expect(matchesStatus("ACTIVE", "active")).toBe(true);
  expect(matchesStatus("DRAFT", "active")).toBe(false);
  expect(matchesStatus("ARCHIVED", "all")).toBe(true);
  expect(matchesStatus("UNLISTED", "unlisted")).toBe(true);
});

it("matches issue severity without treating attention as an error", () => {
  const issues = [issue("main-under-minimum", "error"), issue("no-alt-text", "attention")];

  expect(matchesIssues(issues, "all")).toBe(true);
  expect(matchesIssues(issues, "any")).toBe(true);
  expect(matchesIssues(issues, "none")).toBe(false);
  expect(matchesIssues(issues, "error")).toBe(true);
  expect(matchesIssues(issues, "attention")).toBe(true);
  expect(matchesIssues([issue("no-alt-text", "attention")], "error")).toBe(false);
  expect(matchesIssues([], "none")).toBe(true);
  expect(matchesIssues([], "any")).toBe(false);
});

it("matches an issue kind on the rule id", () => {
  const small = [issue("extra-under-minimum", "attention")];

  expect(matchesIssueType(small, "all")).toBe(true);
  expect(matchesIssueType(small, "tooSmall")).toBe(true);
  expect(matchesIssueType([issue("main-under-minimum", "error")], "tooSmall")).toBe(true);
  expect(matchesIssueType([issue("main-over-maximum", "error")], "tooLarge")).toBe(true);
  expect(matchesIssueType([issue("extra-over-maximum", "attention")], "tooLarge")).toBe(true);
  expect(matchesIssueType(small, "tooLarge")).toBe(false);
  expect(matchesIssueType([issue("main-over-file-size", "attention")], "fileTooLarge")).toBe(true);
  expect(matchesIssueType([issue("extra-over-file-size", "attention")], "fileTooLarge")).toBe(true);
  expect(
    matchesIssueType([issue("extra-under-minimum", "attention"), issue("no-alt-text", "attention")], "tooSmall"),
  ).toBe(true);
  expect(matchesIssueType([issue("no-image", "error")], "noImage")).toBe(true);
  expect(matchesIssueType([issue("no-alt-text", "attention")], "noAltText")).toBe(true);
});

it("requires every filter to match", () => {
  const failingStatus = { issues: "none" as const, issueType: "all" as const, status: "draft" as const };

  expect(matchesProductFilters(clean, { issues: "all", issueType: "all", status: "all" })).toBe(true);
  expect(matchesProductFilters(clean, failingStatus)).toBe(false);
  expect(matchesProductFilters(clean, { issues: "error", issueType: "all", status: "active" })).toBe(false);
  expect(hasProductFilters({ issues: "all", issueType: "all", status: "all" })).toBe(false);
  expect(hasProductFilters(failingStatus)).toBe(true);
});
