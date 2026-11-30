import type { Metadata } from "next";
import { Suspense } from "react";
import { PermissionGate } from "@/src/features/auth";
import { SavedCards } from "@/src/features/payments";

export const metadata: Metadata = { title: "Saved cards" };

// Attendees who can pay (roles user and speaker): PAYMENT_CHECKOUT. A guest sees "log in"; an
// organizer or admin (no attendee permissions) sees "no access". The API checks the same
// permission and only ever touches the caller's own cards. The Suspense is needed because the page
// reads the address a bank's full-page 3-D Secure returns to (useSearchParams).
export default function SavedCardsPage() {
  return (
    <PermissionGate permissions={["PAYMENT_CHECKOUT"]}>
      <Suspense>
        <SavedCards />
      </Suspense>
    </PermissionGate>
  );
}
