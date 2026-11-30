"use client";

import {
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import { usePathname } from "next/navigation";
import type { ComponentProps } from "react";
import type { PayOutcome } from "../types/pay-outcome";
import { outcomeOfConfirmation } from "../utils/payment-outcome";
import { PAYMENT_ELEMENT_OPTIONS } from "../utils/stripe-appearance";
import { Checkout } from "./Checkout";
import type { CheckoutMethod } from "./CheckoutMethods";

type Props = Omit<
  ComponentProps<typeof Checkout>,
  "onPay" | "newCardSlot" | "canPay"
> & {
  /** The one-time key of THIS payment. Passed to Stripe.js and nowhere else: never logged, stored or shown. */
  clientSecret: string;
  /** Stripe took the payment: the page starts waiting for the webhook. */
  onAccepted: () => void;
  /**
   * A card payment is in flight (true when it starts, false when Stripe has answered or it broke).
   * The page needs it so a hold that runs out meanwhile does not replace this screen: a 3-D Secure
   * step can outlast the hold, and the money may still be taken.
   */
  onPaying: (paying: boolean) => void;
};

/**
 * The checkout page wired to Stripe.js. Must sit inside Stripe's <Elements> (the container does).
 * It owns the two ways of paying and nothing else:
 * - a saved card: `confirmCardPayment` with that card's id (no card form on screen);
 * - a new card: the Payment Element, then `confirmPayment`. The number is typed into Stripe's
 *   iframe and goes straight to Stripe. The card is not saved (no `setup_future_usage`).
 *
 * Both handle the bank's 3-D Secure pop-up themselves. `redirect: "if_required"` only leaves the
 * page for a bank that insists on a full page, and that bank sends the buyer back to this address.
 * What Stripe answered is turned into confirming / declined / "cannot tell" by
 * `outcomeOfConfirmation`, which never says "paid": only the webhook confirms money.
 */
export function StripeCheckout({
  clientSecret,
  onAccepted,
  onPaying,
  ...checkout
}: Props) {
  const stripe = useStripe();
  const elements = useElements();
  const pathname = usePathname();

  async function handlePay(method: CheckoutMethod): Promise<PayOutcome> {
    if (!stripe) throw new Error("Stripe.js is not loaded yet");

    onPaying(true);
    try {
      let result;
      if (method.kind === "saved") {
        result = await stripe.confirmCardPayment(clientSecret, {
          payment_method: method.cardId,
        });
      } else {
        if (!elements) throw new Error("The card form is not ready yet");
        result = await stripe.confirmPayment({
          elements,
          confirmParams: {
            // Only used if the card's bank sends the buyer to its own page: they come back here.
            return_url: `${window.location.origin}${pathname}`,
          },
          redirect: "if_required",
        });
      }

      const outcome = outcomeOfConfirmation(result);
      // Before the flag is cleared, so the page never has a moment with neither "paying" nor
      // "waiting for the webhook".
      if (outcome.kind === "confirming") onAccepted();
      return outcome;
    } finally {
      onPaying(false);
    }
  }

  return (
    <Checkout
      {...checkout}
      onPay={handlePay}
      canPay={Boolean(stripe)}
      newCardSlot={<PaymentElement options={PAYMENT_ELEMENT_OPTIONS} />}
    />
  );
}
