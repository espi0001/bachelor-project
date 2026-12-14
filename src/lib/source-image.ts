/**
 * The source image a generated image is made from: one of the product's images, or a file uploaded from the
 * user's device, and optionally the part of it the AI uses. Shared by the generate dialog and the server actions.
 */

/**
 * The part of a source image the AI uses, as shares (0–1) of the image's width and height, measured from the top left.
 * Shares instead of pixels, so the same area fits the image whatever size it is shown or downloaded at.
 */
export type CropArea = { x: number; y: number; width: number; height: number };

/** The smallest crop side, as a share of the image side, so the AI still gets enough of the product to work from. */
export const MIN_CROP_SIDE = 0.05;

/**
 * What the browser sends to generateImage. The server checks it, since anything from the browser can be changed.
 * Without `crop`, the whole image is used.
 */
export type SourceImageChoice =
  | { kind: "product-image"; imageId: string; crop?: CropArea }
  | { kind: "upload"; path: string; crop?: CropArea };

/** File extension per accepted content type. Matches allowed_mime_types on the "source-images" bucket. */
export const SOURCE_IMAGE_EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;
export type SourceImageContentType = keyof typeof SOURCE_IMAGE_EXTENSIONS;

/** Same as file_size_limit on the "source-images" bucket, which enforces it again on upload. */
export const SOURCE_IMAGE_MAX_BYTES = 10 * 1024 * 1024;

export function isSourceImageContentType(value: unknown): value is SourceImageContentType {
  return typeof value === "string" && Object.hasOwn(SOURCE_IMAGE_EXTENSIONS, value);
}

/** Allows for rounding in the browser, so a frame dragged to the edge is not refused for being 1e-12 past it. */
const CROP_TOLERANCE = 1e-6;

/** True for a crop area that lies inside the image and is not smaller than MIN_CROP_SIDE. */
export function isCropArea(value: unknown): value is CropArea {
  if (typeof value !== "object" || value === null) return false;
  const { x, y, width, height } = value as Record<string, unknown>;
  if (![x, y, width, height].every((n) => typeof n === "number" && Number.isFinite(n))) return false;
  const area = value as CropArea;
  return (
    area.x >= 0 &&
    area.y >= 0 &&
    area.width >= MIN_CROP_SIDE - CROP_TOLERANCE &&
    area.height >= MIN_CROP_SIDE - CROP_TOLERANCE &&
    area.x + area.width <= 1 + CROP_TOLERANCE &&
    area.y + area.height <= 1 + CROP_TOLERANCE
  );
}

export function isSourceImageChoice(value: unknown): value is SourceImageChoice {
  if (typeof value !== "object" || value === null) return false;
  const choice = value as Record<string, unknown>;
  if (choice.crop !== undefined && !isCropArea(choice.crop)) return false;
  if (choice.kind === "product-image") return typeof choice.imageId === "string";
  if (choice.kind === "upload") return typeof choice.path === "string";
  return false;
}

/** The whole image as a CropArea, e.g. the starting frame in the focus editor. */
export const FULL_IMAGE: CropArea = { x: 0, y: 0, width: 1, height: 1 };

/** Places an element over `area` of its parent, with the area's shares as percentages. */
export function areaStyle(area: CropArea) {
  return {
    left: `${area.x * 100}%`,
    top: `${area.y * 100}%`,
    width: `${area.width * 100}%`,
    height: `${area.height * 100}%`,
  };
}

/**
 * The largest box with width over height `ratio` that fits a square, as shares of the square's side: the box an
 * object-contain image fills in a square tile.
 */
export function containBox(ratio: number): { width: number; height: number } {
  return ratio >= 1 ? { width: 1, height: 1 / ratio } : { width: ratio, height: 1 };
}

/**
 * Where an image fitted inside a square (object-contain) sits, as shares of the square: centred, and filling the square
 * only one way. `imageRatio` is width divided by height.
 */
export function imageBoxInSquare(imageRatio: number): CropArea {
  const box = containBox(imageRatio);
  return { x: (1 - box.width) / 2, y: (1 - box.height) / 2, width: box.width, height: box.height };
}

/**
 * Adds " · focus area set" to a text about a source image when the user framed a part of it, so the dialog says it the
 * same way everywhere. Not "cropped": user tests showed that word made people think the image itself was changed.
 */
export function withFocusNote(text: string, crop: CropArea | undefined): string {
  return crop ? `${text} · focus area set` : text;
}
