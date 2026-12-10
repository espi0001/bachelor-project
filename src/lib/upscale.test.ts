/** Checks upscalePlan against Photoroom's published limits and this project's 50 px floor. */

import { expect, it } from "vitest";

import { upscalePlan } from "./upscale";

// Photoroom, https://docs.photoroom.com/image-editing-api-plus-plan/preview-ai-upscale :
// AI Upscale multiplies both sides by 4, ai.slow accepts at most 512×512, ai.fast at most 1,000×1,000.
// The finished short side aims at Google's announced 500 px. Below 50 px after shrinking is this project's own floor.

it("refuses an image whose size Shopify did not report", () => {
  expect(upscalePlan(null, null)).toEqual({ ok: false, block: "size-unknown" });
  expect(upscalePlan(100, null)).toEqual({ ok: false, block: "size-unknown" });
  expect(upscalePlan(null, 100)).toEqual({ ok: false, block: "size-unknown" });
});

it("refuses an image whose short side is already at least 500", () => {
  expect(upscalePlan(500, 500)).toEqual({ ok: false, block: "meets-requirements" });
  expect(upscalePlan(499, 800).ok).toBe(true);
});

it("shrinks a source larger than 512 on the long side down to that limit", () => {
  expect(upscalePlan(400, 800)).toEqual({
    ok: true,
    shrinkTo: { width: 256, height: 512 },
    passes: 1,
    needsResize: false,
    width: 1024,
    height: 2048,
  });
});

it("uses one pass when that already reaches 500, and a resize when a second pass would exceed 1000", () => {
  expect(upscalePlan(125, 200)).toMatchObject({ ok: true, passes: 1, needsResize: false, width: 500, height: 800 });
  expect(upscalePlan(80, 251)).toEqual({
    ok: true,
    shrinkTo: null,
    passes: 1,
    needsResize: true,
    width: 500,
    height: 1569,
  });
});

it("uses two passes when one pass stays under 500 and the first result still fits in 1000", () => {
  expect(upscalePlan(80, 250)).toEqual({
    ok: true,
    shrinkTo: null,
    passes: 2,
    needsResize: false,
    width: 1280,
    height: 4000,
  });
});

it("refuses an image that is under 50 px on the short side after shrinking, and accepts exactly 50", () => {
  expect(upscalePlan(10, 100)).toEqual({ ok: false, block: "too-small" });
  expect(upscalePlan(40, 2000)).toEqual({ ok: false, block: "too-small" });
  expect(upscalePlan(50, 100)).toEqual({
    ok: true,
    shrinkTo: null,
    passes: 2,
    needsResize: false,
    width: 800,
    height: 1600,
  });
});
