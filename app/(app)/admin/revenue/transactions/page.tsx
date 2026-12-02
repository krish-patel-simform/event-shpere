import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { RevenueTransactionsScreen } from "@/src/features/platform-revenue";

export const metadata: Metadata = { title: "Platform revenue · Transactions" };

// The platform's own Stripe ledger: PAYMENT_VIEW_ALL. LIVE from Stripe through our server
// (GET /api/admin/revenue/transactions), paged with Stripe's cursors (after / before).
export default function RevenueTransactionsPage() {
  return (
    <PermissionGate permissions={["PAYMENT_VIEW_ALL"]}>
      <RevenueTransactionsScreen />
    </PermissionGate>
  );
}
