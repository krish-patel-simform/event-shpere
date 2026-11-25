import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { AdminPayoutAccounts } from "@/src/features/payments";

export const metadata: Metadata = { title: "Payout accounts" };

// Admin only: seeing every organizer's payout account needs PAYMENT_VIEW_ALL. A guest sees "log
// in", anyone else without it "no access". The API checks the same permission.
export default function AdminPayoutAccountsPage() {
  return (
    <PermissionGate permissions={["PAYMENT_VIEW_ALL"]}>
      <AdminPayoutAccounts />
    </PermissionGate>
  );
}
