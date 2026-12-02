import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { EarningsPayoutsScreen } from "@/src/features/earnings";

export const metadata: Metadata = { title: "Earnings · Payouts" };

// The bank transfers Stripe made to the organizer: PAYMENT_VIEW_EVENT. Sample data for now.
export default function EarningsPayoutsPage() {
  return (
    <PermissionGate permissions={["PAYMENT_VIEW_EVENT"]}>
      <EarningsPayoutsScreen />
    </PermissionGate>
  );
}
