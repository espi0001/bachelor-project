/** Shared limits and the writing template for the visual tone of voice, used by the form and its server action. */

/**
 * Photoroom states no limit for background.prompt. 1,000 characters is enough for the template and keeps prompts short.
 */
export const VISUAL_TONE_OF_VOICE_MAX_LENGTH = 1000;

// Shown as the placeholder. No "Avoid" heading: prompts work best when they say what to show, and the old example
// ("people") contradicted lifestyle images of apparel, which are always on a model.
export const VISUAL_TONE_OF_VOICE_TEMPLATE = [
  "Mood: e.g. calm and Scandinavian",
  "Light: e.g. soft morning daylight from the side",
  "Background: e.g. a light wooden table in a bright living room",
  "Colours: e.g. warm whites, sand and pale green",
].join("\n");
