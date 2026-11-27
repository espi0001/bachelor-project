/**
 * Generates product images with Photoroom, one function per image type.
 */

import "server-only";
import { photoroomEdit, type PhotoroomResult } from "./client";

/**
 * Used when the store has no visual tone of voice, so a lifestyle image can still be generated.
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

/** Space around the product, as a share of the image. The same for every image type, so they look alike. */
const IMAGE_PADDING = "0.2";

/**
 * "Apparel & Accessories" in Shopify's Standard Product Taxonomy: clothing, clothing accessories (caps,
 * scarves), shoes, bags and jewellery. Subcategories add "-<n>" to the ID, e.g. ".../aa-2-17-1".
 */
const APPAREL_CATEGORY_ID = "gid://shopify/TaxonomyCategory/aa";

/** True if the product is something a person wears or carries, so its lifestyle image shows it on a model. */
function isApparel(categoryId: string | null): boolean {
  return categoryId === APPAREL_CATEGORY_ID || (categoryId?.startsWith(`${APPAREL_CATEGORY_ID}-`) ?? false);
}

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
    "background.color": "FFFFFF",
    padding: IMAGE_PADDING,
  });
}

/**
 * "Lifestyle image" in our app, chosen from the product's Shopify category:
 * - Apparel & Accessories (clothing, caps, shoes, bags, jewellery): Photoroom's Virtual Model puts the
 *   product on an AI model in a scene. Photoroom picks the model, scene and pose. Photoroom documents it
 *   for clothing, so accessories may look less good. Docs: https://docs.photoroom.com/image-editing-api-plus-plan/virtual-model
 * - Anything else, or no category: the product cut out of the chosen source image and placed in a
 *   new, realistic AI scene described by the store's visual tone of voice (a neutral prompt if none).
 *   Docs: https://docs.photoroom.com/image-editing-api-plus-plan/positioning
 * Works from any source image, not only a packshot.
 */
export function generateLifestyleImage(
  image: Blob,
  visualToneOfVoice: string | null,
  categoryId: string | null,
): Promise<PhotoroomResult> {
  if (isApparel(categoryId)) {
    return photoroomEdit(image, {
      "virtualModel.mode": "ai.auto",
      // Portrait 3:4, the same format as the packshot.
      "virtualModel.size": "PORTRAIT_HD_4_3",
    });
  }

  return photoroomEdit(
    image,
    {
      "background.prompt": visualToneOfVoice || DEFAULT_LIFESTYLE_PROMPT,
      // Fixed placement instead of copying the source image's: the product is centred with space
      // around it in a portrait 3:4 image, the same format as the packshot.
      referenceBox: "subjectBox",
      padding: IMAGE_PADDING,
      outputSize: "1536x2048",
    },
    { "pr-ai-background-model-version": LIFESTYLE_BACKGROUND_MODEL },
  );
}
