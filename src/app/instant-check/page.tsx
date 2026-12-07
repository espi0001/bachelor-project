/** Temporary page that checks the connection to the Instant API by showing the active organization's name. */

import { Suspense } from "react";
import { auth } from "@clerk/nextjs/server";
import { InstantApiError, instantFetch } from "@/lib/instant/client";

export const metadata = {
  title: "Instant check",
};

type InstantOrganization = {
  data: { id: string; name: string; slug: string };
};

export default function InstantCheckPage() {
  return (
    <div>
      <h1 className="mb-6 text-2xl font-semibold">Instant connection</h1>
      <Suspense fallback={<p className="text-zinc-500">Asking Instant…</p>}>
        <OrganizationName />
      </Suspense>
    </div>
  );
}

async function OrganizationName() {
  const { orgId } = await auth();
  if (!orgId) {
    return <p className="text-zinc-500">Select an organization first.</p>;
  }

  let organization: InstantOrganization["data"];
  try {
    ({ data: organization } = await instantFetch<InstantOrganization>("/platform/organization"));
  } catch (e) {
    if (!(e instanceof InstantApiError)) throw e;
    return (
      <div role="alert">
        <p>Instant answered with status {e.status}.</p>
        <pre className="mt-2 overflow-x-auto text-sm text-zinc-500">{e.body}</pre>
      </div>
    );
  }

  return (
    <p>
      Connected to <strong>{organization.name}</strong> ({organization.slug})
    </p>
  );
}
