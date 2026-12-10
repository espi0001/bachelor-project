/**
 * Settings card that shows which Instant organization the app reads products from, and the shop Instant has connected
 * to it. There is nothing to connect or disconnect here: Instant knows the organization from the sign-in, so switching
 * the Clerk organization switches it too, and the shop is connected in Instant.
 */

import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { InstantApiError } from "@/lib/instant/client";
import { getShopConnection, isShopCondition, type ShopConnection } from "@/lib/instant/connections";
import { getInstantOrganization, type InstantOrganization } from "@/lib/instant/organization";
import { SettingsCard } from "./settings-card";

const TITLE = "Instant connection";
const DESCRIPTION = "The Instant organization that products and images are fetched from.";

const ROW_CLASSES =
  "flex items-center justify-between gap-3 border-b border-default py-2.5 typography-body-sm dark:border-white/15";

/** The shop's import state in words. The three steps before "in sync" are one state for the merchant. */
function shopState(condition: string): { label: string; variant: BadgeVariant } {
  if (condition === "in_sync") return { label: "In sync", variant: "success" };
  if (isShopCondition(condition)) return { label: "Importing", variant: "warning" };
  // A state Instant added later: shown as Instant names it, without claiming it is good or bad.
  return { label: condition || "Unknown", variant: "info" };
}

/** The shop, null when Instant has none, or "failed" when Instant did not answer. The organization still shows then. */
async function loadShop(): Promise<ShopConnection | null | "failed"> {
  try {
    return await getShopConnection();
  } catch (e) {
    if (!(e instanceof InstantApiError)) throw e;
    console.error(e);
    return "failed";
  }
}

export async function InstantConnectionCard() {
  // Started first so both requests to Instant run at the same time.
  const shopPromise = loadShop();
  let organization: InstantOrganization;
  try {
    organization = await getInstantOrganization();
  } catch (e) {
    if (!(e instanceof InstantApiError)) throw e;
    console.error(e);
    return (
      <SettingsCard title={TITLE} description={DESCRIPTION} status={<Badge variant="error">Not connected</Badge>}>
        <p role="alert" className="typography-body-sm text-secondary dark:text-zinc-400">
          Instant did not answer (status {e.status}). Try again in a moment.
        </p>
      </SettingsCard>
    );
  }

  const rows = [
    { label: "Organization", value: organization.name },
    { label: "Handle", value: organization.slug },
    { label: "Platform", value: "Instant" },
  ];
  const shop = await shopPromise;

  return (
    <SettingsCard title={TITLE} description={DESCRIPTION} status={<Badge variant="success">Connected</Badge>}>
      <dl>
        {rows.map(({ label, value }) => (
          <div key={label} className={ROW_CLASSES}>
            <dt className="text-secondary dark:text-zinc-400">{label}</dt>
            <dd className="min-w-0 break-all text-right text-primary dark:text-zinc-100">{value}</dd>
          </div>
        ))}
      </dl>
      <ShopSection shop={shop} />
      <p className="pt-1 typography-body-sm text-secondary dark:text-zinc-400">
        To use another organization, switch organization in the menu.
      </p>
    </SettingsCard>
  );
}

function ShopSection({ shop }: { shop: ShopConnection | null | "failed" }) {
  const state = shop && shop !== "failed" ? shopState(shop.condition) : null;
  return (
    <section aria-labelledby="shop-heading" className="flex flex-col pt-3">
      <h3 id="shop-heading" className="typography-label text-primary dark:text-zinc-100">
        Shop
      </h3>
      {shop === "failed" ? (
        <p role="alert" className="py-2.5 typography-body-sm text-secondary dark:text-zinc-400">
          Instant did not return the shop. Try again in a moment.
        </p>
      ) : shop === null ? (
        <p className="py-2.5 typography-body-sm text-secondary dark:text-zinc-400">
          No shop is connected to this organization in Instant.
        </p>
      ) : (
        <dl>
          <div className={ROW_CLASSES}>
            <dt className="text-secondary dark:text-zinc-400">Name</dt>
            <dd className="min-w-0 break-all text-right text-primary dark:text-zinc-100">{shop.name}</dd>
          </div>
          <div className={ROW_CLASSES}>
            <dt className="text-secondary dark:text-zinc-400">State</dt>
            <dd>
              {state && <Badge variant={state.variant}>{state.label}</Badge>}
            </dd>
          </div>
        </dl>
      )}
    </section>
  );
}
