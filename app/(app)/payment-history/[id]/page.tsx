import type { Metadata } from "next";
import { Suspense } from "react";
import { PermissionGate } from "@/src/features/auth";
import { PaymentReceiptScreen } from "@/src/features/payment-history";

export const metadata: Metadata = { title: "Receipt" };

// One receipt of the buyer's own history: roles user and speaker, PAYMENT_VIEW_OWN. The API checks
// the same permission AND that the payment or refund belongs to the caller, so someone else's id
// shows "We can't find this receipt" (404), never "not yours".
// The Suspense is needed because `params` is request data (cacheComponents).
export default function ReceiptPage(props: PageProps<"/payment-history/[id]">) {
  return (
    <PermissionGate permissions={["PAYMENT_VIEW_OWN"]}>
      <Suspense>
        <ReceiptSection params={props.params} />
      </Suspense>
    </PermissionGate>
  );
}

async function ReceiptSection({
  params,
}: Pick<PageProps<"/payment-history/[id]">, "params">) {
  const { id } = await params;
  return <PaymentReceiptScreen id={id} />;
}
