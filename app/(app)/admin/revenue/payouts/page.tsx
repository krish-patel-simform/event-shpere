import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { RevenuePayoutsScreen } from "@/src/features/platform-revenue";

export const metadata: Metadata = { title: "Platform revenue · Payouts" };

// The transfers from the EventSphere Stripe account to the platform bank: PAYMENT_VIEW_ALL.
// Sample data for now.
export default function RevenuePayoutsPage() {
  return (
    <PermissionGate permissions={["PAYMENT_VIEW_ALL"]}>
      <RevenuePayoutsScreen />
    </PermissionGate>
  );
}
