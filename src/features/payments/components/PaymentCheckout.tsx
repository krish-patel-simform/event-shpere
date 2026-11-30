"use client";

import { Elements } from "@stripe/react-stripe-js";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ApiError } from "@/src/core/api-client/base-api.service";
import { Alert, Button, buttonStyles, Card, Spinner } from "@/src/core/ui";
import { useMe } from "@/src/features/auth";
import { refreshAfterPayment } from "../hooks/payment-cache";
import { useGetMyPayment } from "../hooks/useGetMyPayment";
import { useGetPaymentIntent } from "../hooks/useGetPaymentIntent";
import { useGetSavedCardList } from "../hooks/useGetSavedCardList";
import { useReadPaymentReturn } from "../hooks/useReadPaymentReturn";
import { useSyncMyPayment } from "../hooks/useSyncMyPayment";
import { canStillPay, checkoutKindOf } from "../utils/checkout-state";
import { SLOW_AFTER_MS } from "../utils/confirmation-polling";
import { buildStripeAppearance } from "../utils/stripe-appearance";
import { getStripe } from "../utils/stripe-js";
import { CheckoutResult } from "./CheckoutResult";
import { StripeCheckout } from "./StripeCheckout";

type Props = {
  paymentId: string;
  /** Where the buyer's tickets are listed. */
  myTicketsHref: string;
  /** Where the public event pages live ("/events"); the event's link is added to it. */
  eventsHref: string;
};

const REFUSED_BY_BANK =
  "Your bank did not approve this payment. Check the details or try another card.";

/**
 * The checkout page, from the address to the receipt. What it shows is always OUR server's view of
 * the payment, read again whenever the page opens:
 *
 * 1. The payment, the saved cards and (while the buyer can still pay) the one-time Stripe key are
 *    loaded; the page shows a skeleton, or what went wrong with a way to try again.
 * 2. The buyer pays through Stripe.js (`StripeCheckout`). When Stripe says it took the card, the
 *    payment is read every couple of seconds until the webhook confirms it. Reaching that point is
 *    the ONLY way the page learns the payment is paid.
 * 3. Once it ended (paid, no seat, refunded, hold ended) My tickets and the event page are told to
 *    read themselves again, so they do not keep showing "payment pending".
 *
 * A bank that needs a full page sends the buyer back with the result in the address
 * (`useReadPaymentReturn`): accepted goes straight to waiting, refused reopens the form with a
 * message. Needs a <Suspense> boundary above it (useSearchParams).
 */
export function PaymentCheckout({
  paymentId,
  myTicketsHref,
  eventsHref,
}: Props) {
  const queryClient = useQueryClient();
  const returned = useReadPaymentReturn();
  const [waitingSince, setWaitingSince] = useState<number | null>(() =>
    returned === "accepted" ? Date.now() : null,
  );
  const [slow, setSlow] = useState(false);
  // A card payment is in flight right now (told by StripeCheckout).
  const [paying, setPaying] = useState(false);
  // Opened on a payment that had already ended: has Stripe been asked whether it was paid?
  const [lateChecked, setLateChecked] = useState(false);

  const payment = useGetMyPayment(paymentId, { waitingSince });
  const sync = useSyncMyPayment(paymentId);
  const { mutate: syncPayment } = sync;
  const cards = useGetSavedCardList();
  const me = useMe({ refetchOnMount: false });

  const kind = payment.data ? checkoutKindOf(payment.data) : null;
  const buyerCanPay = kind !== null && canStillPay(kind);
  const showForm = buyerCanPay && waitingSince === null;
  const intent = useGetPaymentIntent(paymentId, showForm);
  // Money may be on its way from THIS page: paying right now, or waiting for the webhook.
  const inFlight = paying || waitingSince !== null;

  // After "We received your payment" for a while with no answer, say so (see confirmation-polling).
  useEffect(() => {
    if (waitingSince === null) return;
    const left = Math.max(0, SLOW_AFTER_MS - (Date.now() - waitingSince));
    const timer = setTimeout(() => setSlow(true), left);
    return () => clearTimeout(timer);
  }, [waitingSince]);

  // The webhook has not come after SLOW_AFTER_MS: stop only waiting for it and ask Stripe, once per
  // slow period. If Stripe says the payment succeeded, the server applies it as the webhook would
  // and the answer goes straight into the page's cache. A failure is silent: the polling and
  // "Check again" are still there. When the wait is slow again after a "Check again", it may ask
  // once more.
  const askedThisSlowPeriod = useRef(false);
  useEffect(() => {
    if (!slow) {
      askedThisSlowPeriod.current = false;
      return;
    }
    if (waitingSince === null || askedThisSlowPeriod.current) return;
    askedThisSlowPeriod.current = true;
    syncPayment();
  }, [slow, waitingSince, syncPayment]);

  // Opened on a payment that looks ended ("hold ended"): the buyer may still have PAID, with the
  // webhook lost. Before saying "nothing was charged", ask Stripe once. If it says paid, the server
  // applies it and the page moves on; if not, nothing changes. Not while a payment of this page is
  // in flight: that has its own screens.
  const lateCheckStarted = useRef(false);
  useEffect(() => {
    if (kind !== "hold_ended" || inFlight || lateCheckStarted.current) return;
    lateCheckStarted.current = true;
    syncPayment(undefined, { onSettled: () => setLateChecked(true) });
  }, [kind, inFlight, syncPayment]);

  // The payment ended with money involved: other pages must not keep the old "payment pending".
  const refreshed = useRef(false);
  useEffect(() => {
    const moneyMoved =
      kind === "paid" ||
      kind === "paid_no_seat" ||
      kind === "refunded" ||
      kind === "partly_refunded";
    if (moneyMoved && !refreshed.current) {
      refreshed.current = true;
      void refreshAfterPayment(queryClient);
    }
  }, [kind, queryClient]);

  // The server refused to start a payment because things changed (hold ended, already paid):
  // read the payment again, so the page shows how it really stands.
  const intentConflict =
    intent.error instanceof ApiError && intent.error.status === 409;
  const { refetch: refetchPayment } = payment;
  useEffect(() => {
    if (intentConflict) void refetchPayment();
  }, [intentConflict, refetchPayment]);

  // Read once per form, when it opens: the colours of the theme that is on screen.
  const clientSecret = intent.data?.clientSecret;
  const appearance = useMemo(
    () => (clientSecret ? buildStripeAppearance() : undefined),
    [clientSecret],
  );

  // "Check again": ask Stripe now (the server applies a succeeded payment as the webhook would).
  // The click IS the ask of this slow period, and the slow screen stays (with the button showing
  // that it is checking) until the answer is in; then the wait starts over. If asking fails (Stripe
  // or the database is down), at least read our own copy again.
  function checkAgain() {
    askedThisSlowPeriod.current = true;
    setWaitingSince(Date.now());
    syncPayment(undefined, {
      onError: () => void refetchPayment(),
      onSettled: () => setSlow(false),
    });
  }

  // 1. The payment itself.
  if (payment.isPending) return <CheckoutSkeleton />;
  if (!payment.data || kind === null) {
    const notFound =
      payment.error instanceof ApiError && payment.error.status === 404;
    return notFound ? (
      <Problem
        title="We could not find this payment"
        message="It may belong to another account, or it no longer exists."
        action={
          <Link
            href={myTicketsHref}
            className={buttonStyles({ variant: "primary" })}
          >
            Go to My tickets
          </Link>
        }
      />
    ) : (
      <Problem
        title="We could not load your payment"
        message="Check your connection and try again. If you already paid, your ticket will appear under My tickets."
        action={<Button onClick={() => payment.refetch()}>Try again</Button>}
      />
    );
  }

  const data = payment.data;
  const eventHref = `${eventsHref}/${data.event.slug}`;
  const payer = me.data
    ? { name: `${me.data.firstName} ${me.data.lastName}`, email: me.data.email }
    : undefined;

  // 2. The payment is over: say how it ended. Paid, no seat and refunded are always final. "Hold
  //    ended" is not while money may be on its way from this page (paying, or waiting for the
  //    webhook): then the payment screens below keep going, and the webhook or Stripe settles it.
  if (!canStillPay(kind) && !(kind === "hold_ended" && inFlight)) {
    // Opened on an ended payment: wait for the one question to Stripe before saying "nothing was
    // charged", so a buyer whose webhook was lost is never told that.
    if (kind === "hold_ended" && !lateChecked) return <CheckoutChecking />;
    return (
      <CheckoutResult
        kind={kind}
        payment={data}
        myTicketsHref={myTicketsHref}
        eventHref={eventHref}
      />
    );
  }

  // 3. Back from a bank's page that Stripe accepted (or Stripe took the card a moment ago and the
  //    form was closed by a reload): wait for the webhook, no form.
  if (waitingSince !== null && returned === "accepted") {
    return (
      <CheckoutResult
        kind="confirming"
        payment={data}
        myTicketsHref={myTicketsHref}
        eventHref={eventHref}
        slow={slow}
        onCheckAgain={checkAgain}
        checkingAgain={sync.isPending}
      />
    );
  }

  // 4. The form: needs the cards (or their failure) and the one-time key.
  if (cards.isPending || intent.isPending) return <CheckoutSkeleton />;
  if (!clientSecret) {
    const message =
      intent.error instanceof ApiError
        ? intent.error.message
        : "Something went wrong while preparing your payment.";
    return (
      <Problem
        title="We could not start your payment"
        message={message}
        action={
          <>
            <Button onClick={() => intent.refetch()}>Try again</Button>
            <Link
              href={eventHref}
              className={buttonStyles({ variant: "secondary" })}
            >
              Back to event
            </Link>
          </>
        }
      />
    );
  }

  return (
    <div className="space-y-5">
      {cards.isError && (
        <Alert tone="warning" title="We could not load your saved cards">
          You can still pay with a new card.
        </Alert>
      )}
      <Elements
        key={clientSecret}
        stripe={getStripe()}
        options={{ clientSecret, appearance }}
      >
        <StripeCheckout
          clientSecret={clientSecret}
          payment={data}
          cards={cards.data ?? []}
          onAccepted={() => {
            setSlow(false);
            setWaitingSince(Date.now());
          }}
          onPaying={setPaying}
          onHoldEnd={() => void refetchPayment()}
          startMessage={returned === "refused" ? REFUSED_BY_BANK : null}
          confirmingSlow={slow}
          onCheckAgain={checkAgain}
          checkingAgain={sync.isPending}
          myTicketsHref={myTicketsHref}
          eventHref={eventHref}
          payer={payer}
        />
      </Elements>
    </div>
  );
}

/** The one question to Stripe before an ended payment is called "nothing charged". */
function CheckoutChecking() {
  return (
    <div className="mx-auto max-w-xl">
      <Card>
        <div
          role="status"
          className="flex flex-col items-center gap-3 py-6 text-center"
        >
          <Spinner className="size-8 text-info" />
          <p className="font-semibold">
            Checking whether your payment went through…
          </p>
          <p className="max-w-md text-sm text-muted">
            This takes a moment. You do not need to pay again.
          </p>
        </div>
      </Card>
    </div>
  );
}

/** Grey blocks where the page will be, while the first answers are on their way. */
function CheckoutSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading your checkout"
      className="mx-auto max-w-5xl space-y-5"
    >
      <div className="h-8 w-72 animate-pulse rounded bg-surface-subtle" />
      <div className="h-16 animate-pulse rounded-md bg-surface-subtle" />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="h-80 animate-pulse rounded-lg bg-surface-subtle" />
        <div className="h-64 animate-pulse rounded-lg bg-surface-subtle" />
      </div>
    </div>
  );
}

function Problem({
  title,
  message,
  action,
}: {
  title: string;
  message: string;
  action: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-xl">
      <Card>
        <div className="space-y-4">
          <Alert tone="error" title={title}>
            {message}
          </Alert>
          <div className="flex flex-wrap gap-3">{action}</div>
        </div>
      </Card>
    </div>
  );
}
