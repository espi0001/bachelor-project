/**
 * Generates product images with Photoroom, one function per image type.
 */

import "server-only";
import { isApparel, isClothing } from "@/lib/image-types";
import { photoroomEdit, type PhotoroomResult } from "./client";
import { LIFESTYLE_STYLES, type LifestyleSettings } from "./lifestyle-styles";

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
    "background.color": NEUTRAL_BACKGROUND_COLOR,
    padding: PACKSHOT_PADDING,
  });
}

/**
 * What a cutout of worn products removes. A source photo often shows the product on a person, and plain background
 * removal keeps the person, so their skin and hair would count as the product's colour. The packshot has no person,
 * so without this the two cutouts would differ even when the product's colour did not.
 * Singular words, as Photoroom recommends. segmentation.mode is left out on purpose: keepSalientObject would keep the person.
 * Text-guided segmentation is a Photoroom preview feature and may change.
 * Docs: https://docs.photoroom.com/image-editing-api-plus-plan/alpha-text-guided-segmentation
 */
const PERSON_NEGATIVE_PROMPT = "person, face, hair, hand, arm, leg, skin";

/**
 * The cutout options that keep only the product, or null if the product cannot be found reliably, so its colour is
 * not checked:
 * - Clothing: keeps the garment.
 * - Other apparel (sunglasses, shoes, bags, jewellery): keeps the thing named by the category, e.g. "sunglasses", and
 *   also removes garments, which a "keep the main object" cutout would pick on a photo of someone wearing a jacket.
 *   Without a category name there is nothing to ask for, so null.
 * - Anything else: plain background removal, which keeps the main object.
 */
export function productCutoutOptions(
  categoryId: string | null,
  categoryName: string | null,
): Record<string, string> | null {
  if (isClothing(categoryId)) {
    return { "segmentation.prompt": "garment", "segmentation.negativePrompt": PERSON_NEGATIVE_PROMPT };
  }
  if (isApparel(categoryId)) {
    const name = categoryName?.trim().toLowerCase();
    if (!name) return null;
    return { "segmentation.prompt": name, "segmentation.negativePrompt": `${PERSON_NEGATIVE_PROMPT}, garment` };
  }
  return {};
}

/**
 * Only the product, on a transparent background, at its original size. Used to compare the product's colour in the
 * source image and a generated image (see src/lib/color-difference.ts), not shown to anyone.
 * `options` come from productCutoutOptions.
 */
export function cutOutProduct(image: Blob, options: Record<string, string>): Promise<PhotoroomResult> {
  // With no background option, /v2/edit removes the background and leaves it transparent.
  return photoroomEdit(image, { ...options, "export.format": "png" });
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
 * Options shared by every image on a model: Photoroom's Virtual Model shows the product on an AI model.
 * Photoroom documents it for clothing, so accessories may look less good.
 * Docs: https://docs.photoroom.com/image-editing-api-plus-plan/virtual-model
 */
const VIRTUAL_MODEL_OPTIONS = {
  "virtualModel.mode": "ai.auto",
  // Portrait 3:4, the same format as the packshot.
  "virtualModel.size": "PORTRAIT_HD_4_3",
};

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
export function generateOnModel(image: Blob): Promise<PhotoroomResult> {
  return photoroomEdit(image, {
    ...VIRTUAL_MODEL_OPTIONS,
    "virtualModel.scene.preset.name": "studio",
    "virtualModel.pose": "standing",
    "virtualModel.prompt": ON_MODEL_PROMPT,
    "background.color": NEUTRAL_BACKGROUND_COLOR,
    padding: PACKSHOT_PADDING,
  });
}

/**
 * The lifestyle image of apparel: the product on an AI model in the scene of the store's lifestyle
 * style. Without a style, Photoroom picks the scene and pose at random.
 */
function generateApparelLifestyleImage(image: Blob, lifestyle: LifestyleSettings): Promise<PhotoroomResult> {
  const style = lifestyle.style ? LIFESTYLE_STYLES[lifestyle.style] : undefined;
  const options: Record<string, string> = {
    ...VIRTUAL_MODEL_OPTIONS,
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
 * "Lifestyle" in our app. Apparel is shown on an AI model (see generateApparelLifestyleImage). Anything else, or a
 * product with no category, is cut out of the chosen source image and placed in a new, realistic AI scene described
 * by the lifestyle style plus the visual tone of voice (a neutral prompt if neither). Works from any source image, not only a packshot.
 * Docs: https://docs.photoroom.com/image-editing-api-plus-plan/positioning
 */
export function generateLifestyleImage(
  image: Blob,
  lifestyle: LifestyleSettings,
  categoryId: string | null,
): Promise<PhotoroomResult> {
  if (isApparel(categoryId)) return generateApparelLifestyleImage(image, lifestyle);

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
