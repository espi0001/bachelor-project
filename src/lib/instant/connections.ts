/**
 * The organization's shop, as Instant knows it. Instant holds the connection to Shopify, so the app asks Instant
 * whether a shop is connected instead of keeping a connection of its own.
 */

import "server-only";
import { instantFetch } from "./client";

/** How far Instant has come with importing the shop. Not a health check: a shop can be in sync with a broken token. */
export const SHOP_CONDITIONS = ["discovering", "onboarding", "resolving", "in_sync"] as const;
export type ShopCondition = (typeof SHOP_CONDITIONS)[number];

export type ShopConnection = {
  id: string;
  name: string;
  /** One of SHOP_CONDITIONS, or a value Instant added later. Check it with isShopCondition before relying on it. */
  condition: string;
};

/** The part of GET /hub/connections that the app reads. */
type InstantConnection = {
  id: string;
  type: string;
  name: string;
  condition?: string;
};

/** The connection type Instant gives a Shopify shop. */
const SHOPIFY_TYPE = "shopify";

export function isShopCondition(value: string): value is ShopCondition {
  return (SHOP_CONDITIONS as readonly string[]).includes(value);
}

/**
 * The organization's Shopify shop in Instant, or null when it has none. Instant reads the organization from the
 * session token. Throws InstantApiError if Instant does not answer.
 */
export async function getShopConnection(): Promise<ShopConnection | null> {
  const { data } = await instantFetch<{ data: InstantConnection[] }>("/hub/connections");
  const shop = data.find((connection) => connection.type === SHOPIFY_TYPE);
  if (!shop) {
    // Logged so a different type name for Shopify shows up, instead of the app silently saying "no shop".
    if (data.length > 0) console.warn("No Shopify connection in Instant. Connection types:", data.map((c) => c.type));
    return null;
  }
  return {
    id: shop.id,
    name: shop.name,
    condition: shop.condition ?? "",
  };
}
