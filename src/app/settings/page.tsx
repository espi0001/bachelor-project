/** Settings page: tabs for the Instant connection, the organization's members and the lifestyle style and visual tone of voice. */

import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { getOrganizationSettings } from "@/lib/organization-settings";
import { PageHeader } from "@/components/page-header";
import { isLifestyleStyle } from "@/lib/photoroom/lifestyle-styles";
import { InstantConnectionCard } from "./instant-connection-card";
import { OrganizationCard } from "./organization-card";
import { SettingsCard } from "./settings-card";
import { SettingsSkeleton } from "./settings-skeleton";
import { SettingsTabs } from "./settings-tabs";
import { VisualToneOfVoiceForm } from "./visual-tone-of-voice-form";

export const metadata = {
  title: "Settings",
};

export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Settings"
        description="See the Instant connection, set the rules for AI images and manage who has access."
      />
      <Suspense fallback={<SettingsSkeleton />}>
        <SettingsContent />
      </Suspense>
    </div>
  );
}

// auth() and the DB read are per request, so they must render inside Suspense (cacheComponents).
async function SettingsContent() {
  const { orgId } = await auth.protect();
  if (!orgId) {
    return <p className="text-secondary dark:text-zinc-400">Select an organization first.</p>;
  }

  // Each Clerk organization only sees its own settings.
  const settings = await getOrganizationSettings(orgId);
  return (
    <SettingsTabs
      tabs={[
        { id: "instant-connection", label: "Instant connection", content: <InstantConnectionCard /> },
        { id: "organization", label: "Organization", content: <OrganizationCard orgId={orgId} /> },
        {
          id: "visual-tone-of-voice",
          label: "Visual tone of voice",
          content: (
            <SettingsCard
              title="Visual tone of voice"
              description="Used only for lifestyle images. Packshots and on-model images always have a neutral look. Changes apply to images you generate from now on."
            >
              <VisualToneOfVoiceForm
                initialStyle={isLifestyleStyle(settings.lifestyleStyle) ? settings.lifestyleStyle : null}
                initialText={settings.visualToneOfVoice}
              />
            </SettingsCard>
          ),
        },
      ]}
    />
  );
}
