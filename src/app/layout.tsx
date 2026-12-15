/**
 * Root layout: wraps the app in ClerkProvider with the auth redirects, SyncProvider, OverlayCheckProvider and
 * ActivityProvider, and shows the navigation for the page (sidebar or top header) and the messages in the corner
 * ("Sync completed", finished images).
 */

import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { Suspense } from "react";
import { SIGN_IN_URL, SIGN_UP_URL } from "@/lib/auth-routes";
import { SiteNavigation } from "@/components/nav/site-navigation";
import { SyncProvider } from "@/components/sync/sync-provider";
import { OverlayCheckProvider } from "@/components/overlay-check/overlay-check-provider";
import { SyncToast } from "@/components/sync/sync-toast";
import { ActivityProvider } from "@/components/activity/activity-provider";
import { ActivityToast } from "@/components/activity/activity-toast";
import "./globals.css";

// The style guide font. Self-hosted by next/font, so it looks the same on every OS.
const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    template: "%s · Instant Image",
    default: "Instant Image",
  },
  description: "Review the product images of your Instant catalog.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      {/* On desktop the sidebar and the page sit side by side, so the page gets the space the sidebar does not use. */}
      <body className="min-h-full flex flex-col md:has-data-sidebar:flex-row">
        {/* Sign-in goes through /dashboard, which sends the user to /overview. Sign-up goes the same way, since the shop is connected in Instant. Logout returns to the front page. */}
        <ClerkProvider
          signInUrl={SIGN_IN_URL}
          signUpUrl={SIGN_UP_URL}
          signInFallbackRedirectUrl="/dashboard"
          signUpFallbackRedirectUrl="/dashboard"
          afterSignOutUrl="/"
          // Brand blue (--color-instant-blue) on buttons and links in Clerk's forms. Clerk needs the hex value.
          appearance={{ variables: { colorPrimary: "#0f3bfe" } }}
        >
          {/* Here and not on the overview, so "Sync with Instant" keeps running while the user moves between pages. */}
          <SyncProvider>
            {/* Here too, so the overlay check keeps running between pages. */}
            <OverlayCheckProvider>
              {/* Here too, so the list of finished images survives moving between pages. */}
              <ActivityProvider>
                {/* SiteNavigation reads the URL (usePathname), so it must render inside Suspense (cacheComponents). */}
                <Suspense>
                  <SiteNavigation />
                </Suspense>
                {/* flex-1 + flex-col lets pages fill the height (sign-in centers its form with flex-1).
                    min-w-0 lets main shrink next to the sidebar, so wide tables scroll inside their own wrapper. */}
                <main className="mx-auto flex w-full min-w-0 flex-1 flex-col px-4 py-8 md:px-10">
                  {children}
                </main>
                {/* In the layout, so the messages show on whatever page the user is on when the work finishes. Stacked in
                    one corner, so they never cover each other. Capped at the screen height and scrollable, so on a short
                    screen (a phone held sideways) the close buttons never end up above the top edge (WCAG 1.4.10).
                    auto-rows-max keeps each message its full height instead of squeezing it. */}
                <div className="fixed right-4 bottom-4 z-50 grid max-h-[calc(100dvh-2rem)] auto-rows-max justify-items-end gap-2 overflow-y-auto">
                  <SyncToast />
                  <ActivityToast />
                </div>
              </ActivityProvider>
            </OverlayCheckProvider>
          </SyncProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}
