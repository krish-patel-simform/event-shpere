import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { EarningsOverviewScreen } from "@/src/features/earnings";

export const metadata: Metadata = { title: "Earnings" };

// The organizer's own money: PAYMENT_VIEW_EVENT (payments and revenue of the events they
// organize). A guest sees "log in", anyone without it "no access". Sample data for now; the API
// will check the same permission and only ever return this organizer's figures.
export default function EarningsPage() {
  return (
    <PermissionGate permissions={["PAYMENT_VIEW_EVENT"]}>
      <EarningsOverviewScreen />
    </PermissionGate>
  );
}
