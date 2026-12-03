import type { Metadata } from "next";
import { Suspense } from "react";
import { PermissionGate } from "@/src/features/auth";
import { PayoutDetailScreen } from "@/src/features/earnings";

export const metadata: Metadata = { title: "Payout" };

// One payout of the organizer: PAYMENT_VIEW_EVENT. LIVE: GET /api/organizer/earnings/payouts/[id]
// checks the same permission AND asks Stripe for the payout as this organizer's own account(s), so
// another organizer's id shows "We can't find this payout" (404). The payments inside the payout
// are still Static (a later step). The Suspense is needed because `params` is request data
// (cacheComponents).
export default function PayoutPage(
  props: PageProps<"/organizer/earnings/payouts/[payoutId]">,
) {
  return (
    <PermissionGate permissions={["PAYMENT_VIEW_EVENT"]}>
      <Suspense>
        <PayoutSection params={props.params} />
      </Suspense>
    </PermissionGate>
  );
}

async function PayoutSection({
  params,
}: Pick<PageProps<"/organizer/earnings/payouts/[payoutId]">, "params">) {
  const { payoutId } = await params;
  return <PayoutDetailScreen payoutId={payoutId} />;
}
