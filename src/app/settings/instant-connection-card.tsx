/**
 * Settings card that shows which Instant organization the app reads products from. There is nothing to connect or
 * disconnect: Instant knows the organization from the sign-in, so switching the Clerk organization switches it too.
 */

import { Badge } from "@/components/ui/badge";
import { InstantApiError } from "@/lib/instant/client";
import { getInstantOrganization, type InstantOrganization } from "@/lib/instant/organization";
import { SettingsCard } from "./settings-card";

const TITLE = "Instant connection";
const DESCRIPTION = "The Instant organization that products and images are fetched from.";

export async function InstantConnectionCard() {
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

  return (
    <SettingsCard title={TITLE} description={DESCRIPTION} status={<Badge variant="success">Connected</Badge>}>
      <dl>
        {rows.map(({ label, value }) => (
          <div
            key={label}
            className="flex items-center justify-between gap-3 border-b border-default py-2.5 typography-body-sm dark:border-white/15"
          >
            <dt className="text-secondary dark:text-zinc-400">{label}</dt>
            <dd className="min-w-0 break-all text-right text-primary dark:text-zinc-100">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="pt-1 typography-body-sm text-secondary dark:text-zinc-400">
        To use another organization, switch organization in the menu.
      </p>
    </SettingsCard>
  );
}
