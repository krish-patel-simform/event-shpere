import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { EarningsTransactionsScreen } from "@/src/features/earnings";

export const metadata: Metadata = { title: "Earnings · Transactions" };

// Every payment and refund of the organizer's events: PAYMENT_VIEW_EVENT. Sample data for now.
export default function EarningsTransactionsPage() {
  return (
    <PermissionGate permissions={["PAYMENT_VIEW_EVENT"]}>
      <EarningsTransactionsScreen />
    </PermissionGate>
  );
}
