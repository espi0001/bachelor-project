/**
 * Turns a stored colour difference into the status shown on an approval card. Has no server code, so client
 * components can import it.
 */

/**
 * CIEDE2000 difference between the product's average colour in the source image and in the generated image, above
 * which the card warns. Around 2 is visible side by side, but a studio packshot is lit differently from most source
 * photos, so a small difference is expected. Tune this on real products.
 */
export const COLOR_DIFFERENCE_LIMIT = 8;

/** "unchecked": not measured (other image types, older images, or the check failed). */
export type ColorCheck = "matches" | "differs" | "unchecked";

export function colorCheck(colorDifference: number | null): ColorCheck {
  if (colorDifference === null) return "unchecked";
  return colorDifference > COLOR_DIFFERENCE_LIMIT ? "differs" : "matches";
}
