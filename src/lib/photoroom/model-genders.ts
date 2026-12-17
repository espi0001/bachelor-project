/**
 * The AI model a product is shown on in on-model and apparel lifestyle images: a woman or a man, always the same
 * Photoroom preset model for each, so a store's images show the same people.
 */

// No "server-only": the generate dialog shows the labels. The preset names are not secret.

// The ids are saved in generated_image.model_gender, so do not rename one that has been used.
export const MODEL_GENDERS = ["female", "male"] as const;

export type ModelGender = (typeof MODEL_GENDERS)[number];

/** Used when the user does not choose, and for rows made before the choice existed. */
export const DEFAULT_MODEL_GENDER: ModelGender = "female";

export const MODEL_GENDER_LABELS: Record<ModelGender, string> = {
  female: "Woman",
  male: "Man",
};

/**
 * Sent as virtualModel.model.preset.name. A fixed preset per gender, because without one Photoroom uses its default
 * model, and a random model would make every image show a new person. Photoroom's docs list the presets by first name
 * only, so these were chosen by looking at generated images; check one again if either is changed.
 * Docs: https://docs.photoroom.com/image-editing-api-plus-plan/virtual-model
 */
export const MODEL_PRESETS: Record<ModelGender, string> = {
  female: "emma",
  male: "jordan",
};

/** True if the value is one of our gender ids. Use it on values from the browser and the database. */
export function isModelGender(value: unknown): value is ModelGender {
  return typeof value === "string" && (MODEL_GENDERS as readonly string[]).includes(value);
}
