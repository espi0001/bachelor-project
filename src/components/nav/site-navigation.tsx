'use client';
/** Picks the navigation for the current page: the sidebar on the app pages, the top header everywhere else. */

import { usePathname } from "next/navigation";
import { SIGN_IN_URL, SIGN_UP_URL } from "@/lib/auth-routes";
import { SiteHeader } from "@/components/site-header";
import { MobileNav } from "./mobile-nav";
import { NAV_ITEMS, SIDEBAR_ONLY_PATHS, Sidebar, isActivePath } from "./sidebar";

export function SiteNavigation() {
  const pathname = usePathname();

  // Clerk's sign-in and sign-up forms stand alone.
  if (pathname.startsWith(SIGN_IN_URL) || pathname.startsWith(SIGN_UP_URL)) return null;

  const hasSidebar = [...NAV_ITEMS.map((item) => item.href), ...SIDEBAR_ONLY_PATHS].some((href) =>
    isActivePath(pathname, href),
  );
  if (!hasSidebar) return <SiteHeader />;

  // The sidebar is desktop only. Small screens get the top bar with the burger menu instead.
  return (
    <>
      <Sidebar pathname={pathname} />
      <MobileNav pathname={pathname} />
    </>
  );
}
