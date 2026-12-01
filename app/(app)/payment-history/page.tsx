import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { PaymentHistoryScreen } from "@/src/features/payment-history";

export const metadata: Metadata = { title: "Payment history" };

// Buyers only (roles user and speaker): PAYMENT_VIEW_OWN. A guest sees "log in", an organizer or
// admin "no access". The API checks the same permission and only ever returns the caller's own
// payments.
export default function PaymentHistoryPage() {
  return (
    <PermissionGate permissions={["PAYMENT_VIEW_OWN"]}>
      <PaymentHistoryScreen />
    </PermissionGate>
  );
}
