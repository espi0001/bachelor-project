/**
 * Names a product image by its place. Later images are numbered only when there is more than one extra,
 * so a single extra image is not called "Extra image 1".
 */

export function imageRoleLabel(index: number, imageCount: number): string {
  if (index === 0) return "Main image";
  if (imageCount <= 2) return "Extra image";
  return `Extra image ${index}`;
}
