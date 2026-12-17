/**
 * Generates product images with Photoroom, one function per image type, and upscales product images.
 */

import "server-only";
import { isApparel } from "@/lib/image-types";
import { photoroomEdit, type PhotoroomResult } from "./client";
import { UPSCALE_FACTOR, UPSCALE_SLOW_MAX_SIDE } from "@/lib/upscale";
import { LIFESTYLE_STYLES, type LifestyleSettings } from "./lifestyle-styles";
import { MODEL_PRESETS, type ModelGender } from "./model-genders";

/**
 * Used when the store has neither a lifestyle style nor a visual tone of voice, so a lifestyle image can still be generated.
 * Photoroom expands short prompts itself (background.expandPrompt is on by default).
 */
const DEFAULT_LIFESTYLE_PROMPT =
  "a bright, natural everyday setting with soft daylight and a softly blurred background";

/**
 * Photoroom's "Studio" background model. More photorealistic than the default model (3), and it
 * draws the product's shadow into the scene, so no separate AI shadow is needed. It is a beta and slower.
 * Docs: https://docs.photoroom.com/image-editing-api-plus-plan/ai-backgrounds
 */
const LIFESTYLE_BACKGROUND_MODEL = "background-studio-beta-2025-03-17";

/** The plain background of packshots and on-model images. */
const NEUTRAL_BACKGROUND_COLOR = "FEFEFE";

/**
 * Space on each side of a packshot or on-model image, as a share of the image. Leaves up to 84% of the width or height for the
 * product, because Google recommends that the product fills 75-90% of the image.
 * Docs: https://support.google.com/merchants/answer/6324350
 */
const PACKSHOT_PADDING = "0.08";

/** Space on each side of the product in a lifestyle image without a model, so the scene has room. */
const LIFESTYLE_PADDING = "0.2";

/**
 * "Packshot" in our app: Photoroom's Ghost Mannequin, which redraws the garment without the model,
 * as if worn by an invisible mannequin. Photoroom documents it for clothing, but in our tests it
 * also gave the best packshots of other products, so it is used for every product type.
 * Docs: https://docs.photoroom.com/image-editing-api-plus-plan/ghost-mannequin
 */
export function generatePackshot(image: Blob): Promise<PhotoroomResult> {
  return photoroomEdit(image, {
    "ghostMannequin.mode": "ai.auto",
    "ghostMannequin.size": "PORTRAIT_HD_4_3",
    outputSize: "1536x2048",
    "background.color": NEUTRAL_BACKGROUND_COLOR,
    padding: PACKSHOT_PADDING,
  });
}

/**
 * Joins the style's prompt and the store's own text. Either may be missing. Returns `null` when both are.
 * The style comes first, so Photoroom reads the setting before the store's extra details.
 */
function joinPrompt(stylePrompt: string | undefined, visualToneOfVoice: string | null): string | null {
  const parts = [stylePrompt, visualToneOfVoice?.trim()].filter((part): part is string => Boolean(part));
  return parts.length > 0 ? parts.join(", ") : null;
}

/**
 * Options shared by every image on a model: Photoroom's Virtual Model shows the product on the AI model of `gender`.
 * Photoroom documents it for clothing, so accessories may look less good.
 * Docs: https://docs.photoroom.com/image-editing-api-plus-plan/virtual-model
 */
function virtualModelOptions(gender: ModelGender): Record<string, string> {
  return {
    "virtualModel.mode": "ai.auto",
    // Always the same preset person per gender (see MODEL_PRESETS).
    "virtualModel.model.preset.name": MODEL_PRESETS[gender],
    // Portrait 3:4, the same format as the packshot.
    "virtualModel.size": "PORTRAIT_HD_4_3",
    outputSize: "1536x2048",
  };
}

/**
 * Says only what to show, never what to avoid. An even studio makes the cutout in generateOnModel clean.
 */
const ON_MODEL_PROMPT =
  "e-commerce catalogue photo, relaxed natural pose facing the camera, plain seamless light studio backdrop, soft even light";

/**
 * "On model" in our app, for apparel: the product on an AI model on the same plain background as a packshot. Like a
 * packshot it ignores the store's style and visual tone of voice, so every product looks alike.
 * The scene Photoroom makes is removed (its default) and replaced with a fixed colour, because the "studio" scene
 * preset alone did not give a neutral background.
 */
export function generateOnModel(image: Blob, gender: ModelGender): Promise<PhotoroomResult> {
  return photoroomEdit(image, {
    ...virtualModelOptions(gender),
    "virtualModel.scene.preset.name": "studio",
    "virtualModel.pose": "standing",
    "virtualModel.prompt": ON_MODEL_PROMPT,
    "background.color": NEUTRAL_BACKGROUND_COLOR,
    padding: PACKSHOT_PADDING,
  });
}

/**
 * The lifestyle image of apparel: the product on the AI model of `gender` in the scene of the store's lifestyle
 * style. Without a style, Photoroom picks the scene and pose at random.
 */
function generateApparelLifestyleImage(
  image: Blob,
  lifestyle: LifestyleSettings,
  gender: ModelGender,
): Promise<PhotoroomResult> {
  const style = lifestyle.style ? LIFESTYLE_STYLES[lifestyle.style] : undefined;
  const options: Record<string, string> = {
    ...virtualModelOptions(gender),
    // Without these two, Photoroom removes the background, and with it the scene it just made.
    removeBackground: "false",
    referenceBox: "originalImage",
  };
  if (style) {
    options["virtualModel.scene.preset.name"] = style.virtualModel.scene;
    options["virtualModel.pose"] = style.virtualModel.pose;
  }
  const prompt = joinPrompt(style?.virtualModel.prompt, lifestyle.visualToneOfVoice);
  if (prompt) options["virtualModel.prompt"] = prompt;
  return photoroomEdit(image, options);
}

/**
 * The upscale mode for an image whose longest side is `longestSide` px: "ai.slow" whenever it fits, since Photoroom
 * says it gives better quality. upscalePlan only allows sources that fit slow, so only a second pass can be fast.
 */
function upscaleMode(longestSide: number): "ai.slow" | "ai.fast" {
  return longestSide <= UPSCALE_SLOW_MAX_SIDE ? "ai.slow" : "ai.fast";
}

/**
 * "Upscale" in our app: the source image unchanged, but 4 times larger per pass (see upscalePlan in src/lib/upscale.ts).
 * `longestSide` is the source's longest side in px, from Instant; it picks the mode for each pass.
 * Photoroom removes the background by default, so it is turned off, as in Photoroom's own examples.
 * Upscale is a preview feature: Photoroom may change it with two weeks' notice.
 * Docs: https://docs.photoroom.com/image-editing-api-plus-plan/preview-ai-upscale
 */
export async function generateUpscale(image: Blob, longestSide: number, passes: 1 | 2): Promise<PhotoroomResult> {
  const optionsFor = (side: number) => ({
    "upscale.mode": upscaleMode(side),
    referenceBox: "originalImage",
    removeBackground: "false",
  });
  let result = await photoroomEdit(image, optionsFor(longestSide));
  if (passes === 2) {
    // The second pass gets the first result, which is UPSCALE_FACTOR times larger.
    const firstResult = new Blob([new Uint8Array(result.data)], { type: result.contentType });
    result = await photoroomEdit(firstResult, optionsFor(longestSide * UPSCALE_FACTOR));
  }
  return result;
}

/**
 * "Lifestyle" in our app. Apparel is shown on the AI model of `gender` (see generateApparelLifestyleImage). Anything else, or a
 * product with no category, is cut out of the chosen source image and placed in a new, realistic AI scene described
 * by the lifestyle style plus the visual tone of voice (a neutral prompt if neither). Works from any source image, not only a packshot.
 * Docs: https://docs.photoroom.com/image-editing-api-plus-plan/positioning
 */
export function generateLifestyleImage(
  image: Blob,
  lifestyle: LifestyleSettings,
  categoryId: string | null,
  gender: ModelGender,
): Promise<PhotoroomResult> {
  if (isApparel(categoryId)) return generateApparelLifestyleImage(image, lifestyle, gender);

  const style = lifestyle.style ? LIFESTYLE_STYLES[lifestyle.style] : undefined;

  return photoroomEdit(
    image,
    {
      "background.prompt": joinPrompt(style?.backgroundPrompt, lifestyle.visualToneOfVoice) ?? DEFAULT_LIFESTYLE_PROMPT,
      // Fixed placement instead of copying the source image's: the product is centred with space
      // around it in a portrait 3:4 image, the same format as the packshot.
      referenceBox: "subjectBox",
      padding: LIFESTYLE_PADDING,
      outputSize: "1536x2048",
    },
    { "pr-ai-background-model-version": LIFESTYLE_BACKGROUND_MODEL },
  );
}
