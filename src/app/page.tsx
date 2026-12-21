/** Front page: introduces Instant Image and links to sign up / log in, or to the dashboard when signed in. */

import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { ButtonLink } from "@/components/ui/button-link";
import { SIGN_IN_URL, SIGN_UP_URL } from "@/lib/auth-routes";

// TODO: Make a frontpage design
export default function Home() {
  return (
    <div className="mx-auto w-full max-w-6xl flex-1 py-8">
      <p className="mb-8 inline-flex items-center gap-3 rounded-full border border-default px-4 py-2 text-xs font-medium uppercase tracking-wider text-secondary dark:border-white/15 dark:text-zinc-400">
        <span aria-hidden="true" className="h-2 w-2 rounded-full bg-brand" />
        Product image review
      </p>

      <h1 className="max-w-3xl text-5xl font-semibold leading-[1.05] tracking-tight sm:text-7xl">
        Product images you can trust.{" "}
        <em className="text-secondary dark:text-zinc-400">Get ready with Instant Image.</em>
      </h1>

      <p className="mt-8 max-w-xl text-lg leading-8 text-secondary dark:text-zinc-400">
        Sign in with your Instant organization and see every product image in one place, with its size and alt text,
        so you can review them before your customers do.
      </p>

      <div className="mt-10">
        <Suspense>
          <CallToAction />
        </Suspense>
      </div>
    </div>
  );
}

// auth() is dynamic, so it must render inside Suspense (cacheComponents).
async function CallToAction() {
  const { userId } = await auth();

  if (userId) {
    return (
      <ButtonLink href="/dashboard" className="w-fit">
        Go to dashboard
      </ButtonLink>
    );
  }

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:gap-4">
      <ButtonLink href={SIGN_UP_URL}>Sign up</ButtonLink>
      <ButtonLink href={SIGN_IN_URL} variant="secondary">
        Log in
      </ButtonLink>
    </div>
  );
}
