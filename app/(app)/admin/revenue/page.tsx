import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { RevenueOverviewScreen } from "@/src/features/platform-revenue";

export const metadata: Metadata = { title: "Platform revenue" };

// The platform's money, admin only: PAYMENT_VIEW_ALL (payments and revenue on the whole platform).
// A guest sees "log in", anyone without it "no access" (an organizer sees their own Earnings
// instead). Sample data for now; the API will check the same permission.
export default function RevenuePage() {
  return (
    <PermissionGate permissions={["PAYMENT_VIEW_ALL"]}>
      <RevenueOverviewScreen />
    </PermissionGate>
  );
}
