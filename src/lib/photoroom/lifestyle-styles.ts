/**
 * The lifestyle styles a store can pick instead of writing a full prompt, and how each one maps to
 * Photoroom's options for products on a model (Virtual Model) and products in a scene (AI background).
 */

// No "server-only": the Settings form shows the labels and descriptions. The prompts are not secret.

export const LIFESTYLE_STYLE_IDS = ["scandinavian", "cozy", "urban", "outdoors"] as const;

export type LifestyleStyle = (typeof LIFESTYLE_STYLE_IDS)[number];

type LifestyleStyleDefinition = {
  label: string;
  /** One line shown under the label in Settings. */
  description: string;
  /**
   * Sent as background.prompt for products that are not apparel. Describes the surface, the setting and the
   * light, never the product: Photoroom places the cut-out product itself and expands short prompts.
   */
  backgroundPrompt: string;
  /** Sent as virtualModel.* for apparel. Scene and pose must be Photoroom preset names. */
  virtualModel: {
    scene: string;
    pose: string;
    prompt: string;
  };
};

// Docs for the scene and pose names: https://docs.photoroom.com/image-editing-api-plus-plan/virtual-model
export const LIFESTYLE_STYLES: Record<LifestyleStyle, LifestyleStyleDefinition> = {
  scandinavian: {
    label: "Scandinavian minimal",
    description: "Light wood, white walls and soft daylight.",
    backgroundPrompt:
      "on a light oak table in a bright Scandinavian living room with white walls, soft morning daylight from the side, calm and uncluttered, softly blurred background",
    virtualModel: { scene: "goldenlight", pose: "random", prompt: "clean minimal Scandinavian style, soft natural light" },
  },
  cozy: {
    label: "Warm and cozy",
    description: "A warm home with wool, wood and golden evening light.",
    backgroundPrompt:
      "on a knitted wool blanket in a warm home interior, golden evening light from a window, warm wood tones, softly blurred background",
    virtualModel: { scene: "bedroom", pose: "random", prompt: "relaxed and cozy, warm tones" },
  },
  urban: {
    label: "Urban",
    description: "Concrete, city streets and overcast daylight.",
    backgroundPrompt:
      "on a concrete ledge in a city street, overcast daylight, muted grey and neutral tones, shallow depth of field",
    virtualModel: { scene: "street", pose: "random", prompt: "street style, natural daylight" },
  },
  outdoors: {
    label: "Outdoors",
    description: "Nordic nature with moss, stone and green tones.",
    backgroundPrompt:
      "on a mossy stone in a Nordic forest, soft overcast daylight, green and earthy tones, shallow depth of field",
    virtualModel: { scene: "forest", pose: "random", prompt: "outdoor lifestyle, soft daylight" },
  },
};

/** What the store has chosen for its lifestyle images. Both parts are optional. */
export type LifestyleSettings = {
  style: LifestyleStyle | null;
  /** The store's visual tone of voice. With a style it adds details; without one it is the whole prompt. */
  visualToneOfVoice: string | null;
};

/** True if the value is one of our style ids. Use it on values from the browser and the database. */
export function isLifestyleStyle(value: unknown): value is LifestyleStyle {
  return typeof value === "string" && (LIFESTYLE_STYLE_IDS as readonly string[]).includes(value);
}

/**
 * The style a lifestyle image is made with: one picked for this run (an id, or "" for no style), else the saved one.
 * An id the code no longer knows counts as no style.
 */
export function usedLifestyleStyle(picked: string | null | undefined, saved: string | null): LifestyleStyle | "" {
  const style = picked ?? saved;
  return isLifestyleStyle(style) ? style : "";
}

/** How a visual tone of voice reads in the app, e.g. "Urban", "Urban + your own details" or "No style". */
export function toneOfVoiceLabel(style: string, hasOwnDetails: boolean): string {
  const label = isLifestyleStyle(style) ? LIFESTYLE_STYLES[style].label : null;
  if (label) return hasOwnDetails ? `${label} + your own details` : label;
  return hasOwnDetails ? "Your own details" : "No style";
}
