import type { Metadata } from "next";
import { Suspense } from "react";
import { PermissionGate } from "@/src/features/auth";
import { OrganizerPayout } from "@/src/features/payments";

export const metadata: Metadata = { title: "Payout account" };

// Organizers only: connecting a Stripe account needs PAYOUT_ACCOUNT_MANAGE_OWN. A guest sees "log
// in", anyone else without it "no access". The API checks the same permission. The Suspense is
// needed because the page reads Stripe's ?stripe= return parameter (useSearchParams).
export default function OrganizerPayoutPage() {
  return (
    <PermissionGate permissions={["PAYOUT_ACCOUNT_MANAGE_OWN"]}>
      <Suspense>
        <OrganizerPayout />
      </Suspense>
    </PermissionGate>
  );
}
