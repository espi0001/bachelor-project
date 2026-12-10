/** Checks isCropArea against this project's minimum crop of 0.05, with 0.000001 of slack. */

import { expect, it } from "vitest";

import { isCropArea } from "./source-image";

// No external spec. The overview refuses a crop whose side is under 0.05 of the image, and allows 0.000001 past an edge.

it("accepts a crop on the 0.05 boundary and inside the image, including the 0.000001 slack", () => {
  expect(isCropArea({ x: 0, y: 0, width: 0.05, height: 0.05 })).toBe(true);
  expect(isCropArea({ x: 0, y: 0, width: 0.049999, height: 0.049999 })).toBe(true);
  expect(isCropArea({ x: 0, y: 0, width: 1.000001, height: 0.05 })).toBe(true);
  expect(isCropArea({ x: 0, y: 0, width: 0.05, height: 1.000001 })).toBe(true);
});

it("refuses a crop past the slack, under 0.05, or not a finite box", () => {
  expect(isCropArea({ x: 0, y: 0, width: 0.049998, height: 0.05 })).toBe(false);
  expect(isCropArea({ x: 0, y: 0, width: 1.000002, height: 0.05 })).toBe(false);
  expect(isCropArea({ x: -0.000002, y: 0, width: 0.2, height: 0.2 })).toBe(false);
  expect(isCropArea({ x: 0, y: -0.000002, width: 0.2, height: 0.2 })).toBe(false);
  expect(isCropArea({ x: 0, y: 0, width: 0.05, height: 0.049998 })).toBe(false);
  expect(isCropArea({ x: 0, y: 0.9, width: 0.05, height: 0.2 })).toBe(false);
  expect(isCropArea({ x: false, y: 0, width: 0.2, height: 0.2 })).toBe(false);
  expect(isCropArea({ x: 0, y: 0, width: 0.2, height: Number.POSITIVE_INFINITY })).toBe(false);
  expect(isCropArea(null)).toBe(false);
  expect(isCropArea(1)).toBe(false);
  const notAnObject = Object.assign(() => undefined, { x: 0, y: 0, width: 0.2, height: 0.2 });
  expect(isCropArea(notAnObject)).toBe(false);
  expect(isCropArea({ x: 0, y: 0, width: 0.2 })).toBe(false);
});
