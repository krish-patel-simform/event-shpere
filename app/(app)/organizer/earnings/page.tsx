import type { Metadata } from "next";
import { PermissionGate } from "@/src/features/auth";
import { EarningsOverviewScreen } from "@/src/features/earnings";

export const metadata: Metadata = { title: "Earnings" };

// The organizer's own money: PAYMENT_VIEW_EVENT (payments and revenue of the events they
// organize). A guest sees "log in", anyone without it "no access". The sales, refunds, per-day
// chart and per-event table are LIVE (GET /api/organizer/earnings/overview, our database), and so
// is the balance (GET /api/organizer/earnings/balance, read from Stripe); both only ever return
// this organizer's figures. The payouts are still sample data, marked Static on screen, until the
// next Stripe step.
export default function EarningsPage() {
  return (
    <PermissionGate permissions={["PAYMENT_VIEW_EVENT"]}>
      <EarningsOverviewScreen />
    </PermissionGate>
  );
}
