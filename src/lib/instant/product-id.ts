/** Checks that a value is an Instant product id. No server-only code, so links can be built anywhere. */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Length of an Instant product id (a UUID with dashes). */
export const INSTANT_PRODUCT_ID_LENGTH = 36;

/** True when the value looks like an Instant product id. Checked before it goes into an API path. */
export function isInstantProductId(value: string): boolean {
  return UUID_PATTERN.test(value);
}
