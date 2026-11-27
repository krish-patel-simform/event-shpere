import type { Metadata } from "next";
import { Suspense } from "react";
import { PermissionGate } from "@/src/features/auth";
import { PaymentCheckout } from "@/src/features/payments";
import { REGISTRATION_ROUTES } from "@/src/features/registrations";

export const metadata: Metadata = { title: "Checkout" };

// Paying for a ticket: attendees who can pay (roles user and speaker), PAYMENT_CHECKOUT. A guest
// sees "log in"; an organizer or admin sees "no access". The API checks the same permission AND
// that the payment belongs to the caller, so a guessed payment id shows nothing (404).
// The Suspense is needed twice: `params` is request data (cacheComponents), and the checkout reads
// the address a bank's full-page 3-D Secure sends the buyer back to (useSearchParams).
export default function CheckoutPage(
  props: PageProps<"/events/[slug]/checkout/[paymentId]">,
) {
  return (
    <PermissionGate permissions={["PAYMENT_CHECKOUT"]}>
      <Suspense>
        <CheckoutSection params={props.params} />
      </Suspense>
    </PermissionGate>
  );
}

async function CheckoutSection({
  params,
}: Pick<PageProps<"/events/[slug]/checkout/[paymentId]">, "params">) {
  // `[slug]` is only part of the address (the event's link, for the buyer); the payment is found
  // by its id, and the API decides whether it belongs to this user.
  const { paymentId } = await params;
  return (
    <PaymentCheckout
      paymentId={paymentId}
      myTicketsHref={REGISTRATION_ROUTES.myTickets}
      eventsHref={REGISTRATION_ROUTES.browseEvents}
    />
  );
}
