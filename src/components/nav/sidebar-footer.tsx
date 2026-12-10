'use client';
/**
 * Bottom of the sidebar and mobile menu (Figma Sidebar footer 153:600): the active store (organization) switcher and
 * Clerk's user button, with grey placeholders while Clerk loads.
 */

import { ClerkLoaded, ClerkLoading, OrganizationSwitcher, UserButton } from "@clerk/nextjs";
import { Skeleton } from "@/components/ui/skeleton";

// Clerk renders the switcher, so its parts are styled through `appearance` to look like Figma:
// a 20px brand square, the store name in secondary text and a small chevron.
const SWITCHER_APPEARANCE = {
  elements: {
    rootBox: "min-w-0",
    organizationSwitcherTrigger:
      "gap-2.5 rounded-md py-1 pl-0 pr-1 typography-body-sm text-secondary hover:bg-subtle focus-ring dark:text-zinc-400",
    organizationPreviewAvatarBox: "size-5 rounded-sm bg-brand",
    organizationPreviewMainIdentifier: "typography-body-sm text-secondary dark:text-zinc-400",
    organizationSwitcherTriggerIcon: "size-3 text-secondary",
  },
};

export function SidebarFooter() {
  return (
    <div className="flex h-7 w-full items-center justify-between gap-2 pl-2">
      {/* Clerk draws these only after its script has loaded in the browser, so on every reload the footer was empty
          first. The placeholders keep their place, so the footer does not jump. */}
      <ClerkLoading>
        <div aria-hidden="true" className="flex items-center gap-2.5">
          <Skeleton className="size-5" />
          <Skeleton className="h-4 w-24" />
        </div>
        <div aria-hidden="true" className="size-7 overflow-hidden rounded-full">
          <Skeleton className="size-full" />
        </div>
      </ClerkLoading>
      <ClerkLoaded>
        {/* A personal account cannot have a store, so only organizations are shown. */}
        <OrganizationSwitcher
          hidePersonal
          afterSelectOrganizationUrl="/dashboard"
          afterCreateOrganizationUrl="/dashboard"
          appearance={SWITCHER_APPEARANCE}
        />
        {/* Clerk's default look on purpose: the group chose not to restyle the avatar. */}
        <UserButton />
      </ClerkLoaded>
    </div>
  );
}
