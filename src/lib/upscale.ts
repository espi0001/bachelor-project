/**
 * The rules for upscaling one of a product's own images: whether it can be upscaled, whether it is shrunk first, and with
 * how many Photoroom passes. Shared by the upscale dialog and the server, so both use the same rules.
 */

import { imageRule } from "@/lib/image-rules/catalog";

/** The size upscaling aims for: Google's minimum for every product image from 31 January 2027. */
export const UPSCALE_TARGET_SIDE = imageRule("main-under-minimum").thresholds!.minSide!;

/** Photoroom's AI Upscale always makes the image 4 times larger. It has no setting for a target size. */
export const UPSCALE_FACTOR = 4;

/**
 * The largest side Photoroom accepts in "ai.slow" mode. The first pass is always slow, because it is the one that has
 * to invent detail, and in our tests "ai.fast" gave hard outlines and flat areas. A larger source is shrunk to fit
 * first: it loses a little detail, but much less than fast costs.
 * Docs: https://docs.photoroom.com/image-editing-api-plus-plan/preview-ai-upscale
 */
export const UPSCALE_SLOW_MAX_SIDE = 512;

/**
 * The largest side Photoroom accepts in "ai.fast" mode. Only a second pass may use fast: its input is already 4 times
 * larger, so fast has more to work with (see upscaleMode in src/lib/photoroom/generate.ts).
 */
export const UPSCALE_FAST_MAX_SIDE = 1000;

/**
 * Below this, the AI has too little to work with, so the result would mostly be guesswork. Checked after shrinking,
 * since that is what Photoroom gets: a very long, thin image can end up too thin.
 */
export const UPSCALE_MIN_INPUT_SIDE = 50;

/** Why an image cannot be upscaled. */
export type UpscaleBlock = "meets-requirements" | "too-small" | "size-unknown";

export type UpscalePlan =
  | {
      ok: true;
      /**
       * The size to shrink the source to before Photoroom, so it fits "ai.slow". Null if it already fits.
       * The server shrinks to fit inside UPSCALE_SLOW_MAX_SIDE itself, so this is for showing and checking only.
       */
      shrinkTo: { width: number; height: number } | null;
      /** One pass makes the image 4 times larger, two passes 16 times. */
      passes: 1 | 2;
      /**
       * True when the passes alone leave the short side under UPSCALE_TARGET_SIDE (a narrow image only fits one pass),
       * so an ordinary resize makes up the rest. The AI pass has done the hard part; the resize is at most 2.5 times
       * (e.g. 50 × 260 → 200 × 1040 → 500 × 2600), and usually much less.
       */
      needsResize: boolean;
      /** The size of the finished image in px. */
      width: number;
      height: number;
    }
  | { ok: false; block: UpscaleBlock };

/** The short text shown on an image that cannot be upscaled. */
export const UPSCALE_BLOCK_LABELS: Record<UpscaleBlock, string> = {
  "meets-requirements": "Meets requirements",
  "too-small": "Too small or narrow to upscale",
  "size-unknown": "Size unknown",
};

/**
 * Decides how to upscale an image of `width` × `height` px, or why it cannot be.
 * Width and height are null when the shop does not report the size, so its size is unknown.
 */
export function upscalePlan(width: number | null, height: number | null): UpscalePlan {
  if (width === null || height === null) return { ok: false, block: "size-unknown" };

  if (Math.min(width, height) >= UPSCALE_TARGET_SIDE) return { ok: false, block: "meets-requirements" };

  // A source larger than slow accepts is shrunk to fit, keeping its proportions. E.g. 400 × 800 becomes 256 × 512.
  const shrink = Math.min(1, UPSCALE_SLOW_MAX_SIDE / Math.max(width, height));
  const shrinkTo = shrink < 1 ? { width: Math.round(width * shrink), height: Math.round(height * shrink) } : null;
  const input = shrinkTo ?? { width, height };
  const shortest = Math.min(input.width, input.height);
  const longest = Math.max(input.width, input.height);

  if (shortest < UPSCALE_MIN_INPUT_SIDE) return { ok: false, block: "too-small" };

  // One pass when it is enough. A second pass only if the first result still fits Photoroom's input limit for fast.
  // Otherwise a resize makes up the rest, e.g. 100 × 400: one pass gives 400 × 1600, too large for a second pass,
  // and a resize gives 500 × 2000.
  const isOnePassEnough = shortest * UPSCALE_FACTOR >= UPSCALE_TARGET_SIDE;
  const fitsSecondPass = longest * UPSCALE_FACTOR <= UPSCALE_FAST_MAX_SIDE;
  const passes = isOnePassEnough || !fitsSecondPass ? 1 : 2;
  const factor = UPSCALE_FACTOR ** passes;
  const needsResize = shortest * factor < UPSCALE_TARGET_SIDE;
  const resize = needsResize ? UPSCALE_TARGET_SIDE / (shortest * factor) : 1;
  return {
    ok: true,
    shrinkTo,
    passes,
    needsResize,
    width: Math.round(input.width * factor * resize),
    height: Math.round(input.height * factor * resize),
  };
}
