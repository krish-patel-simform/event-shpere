import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { RevenueTransactionsScreen } from "@/src/features/platform-revenue";

export const metadata: Metadata = { title: "Platform revenue · Transactions" };

// Every payment and refund on the platform: PAYMENT_VIEW_ALL. Sample data for now.
export default function RevenueTransactionsPage() {
  return (
    <PermissionGate permissions={["PAYMENT_VIEW_ALL"]}>
      <RevenueTransactionsScreen />
    </PermissionGate>
  );
}
