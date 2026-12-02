import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { RevenueOverviewScreen } from "@/src/features/platform-revenue";

export const metadata: Metadata = { title: "Platform revenue" };

// The platform's money, admin only: PAYMENT_VIEW_ALL (payments and revenue on the whole platform).
// A guest sees "log in", anyone without it "no access" (an organizer sees their own Earnings
// instead). LIVE: the volume, per-day chart and top 3 organizers come from our database (GET
// /api/admin/revenue/overview); from Stripe come the platform balance (GET /api/admin/revenue/balance)
// and the fees collected and returned, Stripe's processing cost and the net revenue (GET
// /api/admin/revenue/stripe-summary). All are checked with the same permission.
export default function RevenuePage() {
  return (
    <PermissionGate permissions={["PAYMENT_VIEW_ALL"]}>
      <RevenueOverviewScreen />
    </PermissionGate>
  );
}
