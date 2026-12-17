"use client";

import {
  CircleCheck,
  Clock,
  RotateCcw,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { Button, buttonStyles, Card, Spinner } from "@/src/core/ui";
import type { PaymentStatusDto } from "../schemas/payment-checkout.schemas";
import type { FinishedCheckoutKind } from "../utils/checkout-state";
import { formatMoney } from "../utils/platform-fee-money";

/** The screens that replace the card form. `confirming` is the browser's own: Stripe said yes. */
export type CheckoutResultKind = "confirming" | FinishedCheckoutKind;

type Props = {
  kind: CheckoutResultKind;
  payment: Pick<
    PaymentStatusDto,
    "totalAmount" | "refundedAmount" | "event" | "kind" | "session"
  >;
  /** Where the buyer's tickets are listed. */
  myTicketsHref: string;
  /** The event's public page. */
  eventHref: string;
  /** Only for `confirming`: the webhook is taking longer than usual. */
  slow?: boolean;
  /** Only for a slow `confirming`: asks Stripe and reads the payment again right now. */
  onCheckAgain?: () => void;
  /** The check is running: the button shows it and cannot be pressed again. */
  checkingAgain?: boolean;
};

type Copy = {
  icon: LucideIcon | "spinner";
  iconClass: string;
  title: string;
  body: string;
  note?: string;
};

function copyFor(
  kind: CheckoutResultKind,
  total: string,
  isSeat: boolean,
  refunded: string,
): Copy {
  switch (kind) {
    case "confirming":
      return {
        icon: "spinner",
        iconClass: "text-info",
        title: "We received your payment",
        body: `We are confirming your ${isSeat ? "seat" : "registration"}. This usually takes a few seconds. You do not need to pay again.`,
        note: isSeat
          ? "Closed the page? Your seat will still be booked once the payment is confirmed. Check the session page."
          : "Closed the page? Your ticket will still appear under My tickets once the payment is confirmed.",
      };
    case "paid":
      return {
        icon: CircleCheck,
        iconClass: "text-success",
        title: isSeat ? "Your seat is booked" : "You are registered",
        body: isSeat
          ? `Paid ${total}. Show your event ticket at the session door.`
          : `Paid ${total}. Your ticket is ready.`,
      };
    case "paid_no_seat":
      return {
        icon: TriangleAlert,
        iconClass: "text-warning",
        title: "We could not keep your seat",
        body: `Your payment arrived after the seat was released. We are returning the full ${total} to your card. Your bank may take a few days to show it.`,
      };
    case "refunded":
      return {
        icon: RotateCcw,
        iconClass: "text-info",
        title: "Your payment was refunded",
        body: `The full ${total} was returned to your card. Your bank may take a few days to show it.`,
      };
    case "partly_refunded":
      return {
        icon: RotateCcw,
        iconClass: "text-info",
        title: "Part of your payment was refunded",
        body: `${refunded} of the ${total} was returned to your card. The platform fee is not refunded. Your bank may take a few days to show it.`,
      };
    case "hold_ended":
      return {
        icon: Clock,
        iconClass: "text-warning",
        title: "Your seat hold ended",
        body: "Nothing was charged. The seat has gone back to the pool.",
        note: isSeat
          ? "If seats are left you can book again and pay."
          : "If seats are left you can register again and pay.",
      };
  }
}

/**
 * What the buyer sees instead of the card form once the payment is over (or on its way). The
 * heading is the page's h1. "You are registered" only appears for a payment our server says is
 * confirmed AND holds a seat; the screen right after Stripe says yes is "We received your
 * payment", because only the webhook confirms money.
 */
export function CheckoutResult({
  kind,
  payment,
  myTicketsHref,
  eventHref,
  slow = false,
  onCheckAgain,
  checkingAgain = false,
}: Props) {
  const isSeat = payment.kind === "session_seat";
  const copy = copyFor(
    kind,
    formatMoney(payment.totalAmount),
    isSeat,
    formatMoney(payment.refundedAmount),
  );
  const Icon = copy.icon;
  const showSlow = kind === "confirming" && slow;

  return (
    <div className="mx-auto max-w-xl">
      <Card>
        <div
          role="status"
          className="flex flex-col items-center gap-3 py-4 text-center"
        >
          {Icon === "spinner" ? (
            <Spinner className={`size-8 ${copy.iconClass}`} />
          ) : (
            <Icon aria-hidden="true" className={`size-8 ${copy.iconClass}`} />
          )}
          <h1 className="text-2xl font-semibold">{copy.title}</h1>
          <p className="font-semibold">
            {payment.session?.title ?? payment.event.title}
          </p>
          {payment.session && (
            <p className="text-sm text-muted">{payment.event.title}</p>
          )}
          <p className="max-w-md text-muted">{copy.body}</p>
          {copy.note && (
            <p className="max-w-md text-sm text-muted">{copy.note}</p>
          )}
          {showSlow && (
            <p className="max-w-md text-sm font-semibold">
              This is taking longer than usual. Your payment is safe and you do
              not need to pay again.
            </p>
          )}
        </div>

        <div className="mt-2 flex flex-wrap justify-center gap-3">
          {showSlow && onCheckAgain && (
            <Button
              variant="primary"
              onClick={onCheckAgain}
              isPending={checkingAgain}
            >
              {checkingAgain ? "Checking with Stripe…" : "Check again"}
            </Button>
          )}
          {kind === "paid" && (
            // The page of THIS ticket, with its QR code, straight away (it lives under My tickets:
            // /my-tickets/[eventId]; this feature cannot import the registrations one, so it is
            // built from the list's address, and a test in registrations keeps the two in step).
            <Link
              href={`${myTicketsHref}/${payment.event.id}`}
              className={buttonStyles({ variant: "primary" })}
            >
              View ticket
            </Link>
          )}
          {kind === "hold_ended" && (
            <Link
              href={eventHref}
              className={buttonStyles({ variant: "primary" })}
            >
              Register again
            </Link>
          )}
          {kind !== "confirming" && kind !== "hold_ended" && (
            <Link
              href={eventHref}
              className={buttonStyles({
                variant: kind === "paid" ? "secondary" : "primary",
              })}
            >
              Back to event
            </Link>
          )}
          {kind === "confirming" && (
            <Link
              href={myTicketsHref}
              className={buttonStyles({ variant: "secondary" })}
            >
              Go to My tickets
            </Link>
          )}
        </div>
      </Card>
    </div>
  );
}
