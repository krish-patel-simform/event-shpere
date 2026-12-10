"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { NeedsConnectionNote } from "@/src/core/network/NeedsConnectionNote";
import { useIsOffline } from "@/src/core/network/use-is-offline";
import { Alert, Button, Card } from "@/src/core/ui";
import { useTrackHoldTime } from "../hooks/useTrackHoldTime";
import { PAYMENT_ROUTES } from "../routes";
import type { PaymentStatusDto } from "../schemas/payment-checkout.schemas";
import type { SavedCardDto } from "../schemas/payment-method.schema";
import type { PayOutcome } from "../types/pay-outcome";
import { canStillPay, checkoutKindOf } from "../utils/checkout-state";
import { formatHoldEnd } from "../utils/hold-countdown";
import { formatMoney } from "../utils/platform-fee-money";
import { isCardExpired } from "../utils/saved-card";
import { CheckoutMethods, type CheckoutMethod } from "./CheckoutMethods";
import { CheckoutResult } from "./CheckoutResult";
import { CheckoutSummary } from "./CheckoutSummary";
import { HoldCountdown } from "./HoldCountdown";

export type { PayOutcome };

export type CheckoutProps = {
  payment: PaymentStatusDto;
  cards: SavedCardDto[];
  /**
   * Pays with the chosen method (Stripe.js: confirmCardPayment for a saved card, confirmPayment
   * for a new one). It must never say "paid": at most "confirming". If it throws, the page says it
   * cannot tell whether the card was charged.
   */
  onPay: (method: CheckoutMethod) => Promise<PayOutcome>;
  /** Stripe's card form, shown when "Pay with a new card" is chosen. */
  newCardSlot: ReactNode;
  /** False while Stripe.js is still loading: the Pay button waits. */
  canPay?: boolean;
  /**
   * Called once when the countdown reaches 0, so the page can ask the server what is true now. The
   * countdown is the buyer's clock: this component never decides by itself that the hold is over.
   */
  onHoldEnd?: () => void;
  /** A sentence to show above the form when it opens (the bank's page ended in a refusal). */
  startMessage?: string | null;
  /** The webhook is taking longer than usual: the waiting screen says what to do. */
  confirmingSlow?: boolean;
  /** Asks Stripe and reads the payment again right now (the "Check again" button of a slow wait). */
  onCheckAgain?: () => void;
  /** That check is running (the button shows it). */
  checkingAgain?: boolean;
  myTicketsHref: string;
  eventHref: string;
  manageCardsHref?: string;
  payer?: { name: string; email: string };
};

type Phase = "form" | "processing" | "confirming";

/** The first card that can be used, else a new card: the form never opens with nothing chosen. */
function firstChoice(cards: SavedCardDto[]): CheckoutMethod {
  const usable = cards.find((c) => !isCardExpired(c.expMonth, c.expYear));
  return usable ? { kind: "saved", cardId: usable.id } : { kind: "new" };
}

/**
 * The checkout page: countdown, payment method, Pay button and order summary, or the screen that
 * replaces them once the payment is over. What is shown follows OUR server's view of the payment
 * (`payment`); the only thing the browser decides is the short "processing" and "confirming" time
 * after the buyer presses Pay.
 */
export function Checkout({
  payment,
  cards,
  onPay,
  newCardSlot,
  canPay = true,
  onHoldEnd,
  startMessage = null,
  confirmingSlow = false,
  onCheckAgain,
  checkingAgain = false,
  myTicketsHref,
  eventHref,
  manageCardsHref = PAYMENT_ROUTES.savedCards,
  payer,
}: CheckoutProps) {
  const [selected, setSelected] = useState<CheckoutMethod | null>(() =>
    firstChoice(cards),
  );
  const [phase, setPhase] = useState<Phase>("form");
  const [attemptMessage, setAttemptMessage] = useState<string | null>(
    startMessage,
  );
  const [unsure, setUnsure] = useState(false);
  const { secondsLeft, ended } = useTrackHoldTime(payment.expiresAt, onHoldEnd);
  // Paying needs Stripe and our server: switched off offline, with the reason under the button.
  const offline = useIsOffline();

  const serverKind = checkoutKindOf(payment);
  const total = formatMoney(payment.totalAmount);

  // 1. The server knows the payment is over: show how it ended. Paid, no seat and refunded are
  //    always final. "Hold ended" is NOT while a payment of this page is in flight or waiting for
  //    the webhook: a card taken in the last seconds (or a 3-D Secure step that outlasts the hold)
  //    is not "nothing was charged", so those screens keep going and the webhook settles it.
  const inFlight = phase === "processing" || phase === "confirming";
  if (!canStillPay(serverKind) && !(serverKind === "hold_ended" && inFlight)) {
    return (
      <CheckoutResult
        kind={serverKind}
        payment={payment}
        myTicketsHref={myTicketsHref}
        eventHref={eventHref}
      />
    );
  }
  // 2. Stripe took the card: wait for the webhook, whatever the clock says.
  if (phase === "confirming") {
    return (
      <CheckoutResult
        kind="confirming"
        payment={payment}
        myTicketsHref={myTicketsHref}
        eventHref={eventHref}
        slow={confirmingSlow}
        onCheckAgain={onCheckAgain}
        checkingAgain={checkingAgain}
      />
    );
  }
  // There is deliberately no "the countdown reached 0" screen here. The countdown runs on the
  // buyer's own clock, which can be minutes off, so 0 only makes the page ask the server
  // (`onHoldEnd`). If the hold really ended, the server's answer reaches step 1 above
  // (`serverKind === "hold_ended"`); if not, the form stays and the buyer can still pay.

  const processing = phase === "processing";
  const failure = attemptMessage ?? payment.failureMessage;

  async function handlePay() {
    if (!selected || processing) return;
    setPhase("processing");
    setAttemptMessage(null);
    setUnsure(false);
    try {
      const outcome = await onPay(selected);
      if (outcome.kind === "confirming") {
        setPhase("confirming");
      } else {
        setAttemptMessage(outcome.message);
        setPhase("form");
      }
    } catch {
      // The call broke after Stripe may have taken the card: we cannot say it failed.
      setUnsure(true);
      setPhase("form");
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <Link
        href={eventHref}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Back to event
      </Link>

      <div>
        <h1 className="text-2xl font-semibold">
          {payment.session
            ? "Complete your booking"
            : "Complete your registration"}
        </h1>
        <p className="mt-1 text-muted">
          {payment.session
            ? `Pay ${total} to confirm your seat in ${payment.session.title} (${payment.event.title}).`
            : `Pay ${total} to confirm your ticket for ${payment.event.title}.`}
        </p>
      </div>

      <HoldCountdown secondsLeft={secondsLeft} endsAt={payment.expiresAt} />
      {ended && (
        <p role="status" className="text-sm text-muted">
          Checking whether your hold has ended… You can keep paying until we
          tell you it is over.
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <Card title="Payment">
          <div className="space-y-5">
            {failure && !unsure && (
              <Alert tone="error" title="Your payment did not go through">
                {failure} You have not been charged. Your seat is held until{" "}
                {formatHoldEnd(payment.expiresAt)}, so you can try again.
              </Alert>
            )}
            {unsure && (
              <Alert tone="warning" title="We could not check your payment">
                We could not tell whether the payment went through. Wait a
                moment and look under My tickets before you try again.
              </Alert>
            )}

            <CheckoutMethods
              cards={cards}
              selected={selected}
              onSelect={setSelected}
              disabled={processing}
              manageCardsHref={manageCardsHref}
            />

            {/* Stripe's own card form: the number is typed into Stripe's iframe and never
                reaches EventSphere. */}
            {selected?.kind === "new" && newCardSlot}

            <div className="space-y-2">
              <Button
                fullWidth
                onClick={handlePay}
                isPending={processing}
                disabled={!selected || !canPay || offline}
              >
                {processing ? "Processing payment…" : `Pay ${total}`}
              </Button>
              <NeedsConnectionNote action="pay" />
              <p className="text-center text-sm text-muted">
                {processing
                  ? "Do not refresh or press Back."
                  : "Card details go to Stripe. EventSphere never sees your card number."}
              </p>
            </div>
          </div>
        </Card>

        <CheckoutSummary payment={payment} payer={payer} />
      </div>
    </div>
  );
}
