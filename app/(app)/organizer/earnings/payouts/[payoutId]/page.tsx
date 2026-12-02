import type { Metadata } from "next";
import { Suspense } from "react";
import { PermissionGate } from "@/src/features/auth";
import { PayoutDetailScreen } from "@/src/features/earnings";

export const metadata: Metadata = { title: "Payout" };

// One payout of the organizer: PAYMENT_VIEW_EVENT. The API will check the same permission AND that
// the payout belongs to this organizer's connected account, so another organizer's id shows "We
// can't find this payout" (404). The Suspense is needed because `params` is request data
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
