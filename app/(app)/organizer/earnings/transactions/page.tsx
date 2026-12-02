import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { EarningsTransactionsScreen } from "@/src/features/earnings";

export const metadata: Metadata = { title: "Earnings · Transactions" };

// The organizer's own Stripe ledger: PAYMENT_VIEW_EVENT. LIVE from Stripe through our server
// (GET /api/organizer/earnings/transactions), paged with Stripe's cursors (after / before).
export default function EarningsTransactionsPage() {
  return (
    <PermissionGate permissions={["PAYMENT_VIEW_EVENT"]}>
      <EarningsTransactionsScreen />
    </PermissionGate>
  );
}
