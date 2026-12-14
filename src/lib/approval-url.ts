/** Links to one product's group on the approval page, so the product page and that page agree on the anchor. */

/** The HTML id of a product's group on the approval page. */
export function approvalGroupId(productId: string): string {
  return `group-${productId}`;
}

/** "/approval#group-{id}": the approval page, scrolled to that product's images. */
export function approvalHref(productId: string): string {
  return `/approval#${approvalGroupId(productId)}`;
}
