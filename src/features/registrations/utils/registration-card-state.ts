import type { ApiError } from "../../../core/api-client/base-api.service";
import type {
  MyRegistrationDto,
  RegistrationDto,
  RegistrationPaymentDto,
  TicketedRegistrationDto,
} from "../schemas/registrations.schemas";
import { conflictOf, isPast } from "./api-conflict";

/**
 * Does the user hold a ticket? Only a `registered` registration does: while the seat is just held
 * for a payment (`pending_payment`) there is no ticket code yet.
 */
export function hasTicket(
  registration: RegistrationDto | null | undefined,
): registration is TicketedRegistrationDto {
  return (
    registration?.status === "registered" && registration.ticketCode !== null
  );
}

/** What the card needs to know about the event (a part of the public event page). */
export type RegistrationCardEvent = {
  id: string;
  /** The event's public link: the checkout page lives under it (/events/[slug]/checkout/...). */
  slug: string;
  status: "published" | "cancelled";
  startAt: string;
  endAt: string;
  timezone: string;
  /** Paise: 0 = free. */
  ticketPrice: number;
  /** Seats still free (not registered, not held by someone paying). null = no limit. */
  seatsLeft: number | null;
  /**
   * Seats held right now while their buyer pays. When the event looks full and some are held, the
   * card says so: a held seat comes back if the buyer does not pay in time.
   */
  seatsHeld: number;
  registrationOpensAt: string | null;
  registrationClosesAt: string | null;
};

/**
 * Who is looking. `attendee` = holds REGISTRATION_CREATE (roles user and speaker); `staff` =
 * signed in without it (organizer, admin), the API answers them 403; `unknown` = the account
 * could not be loaded (not a 401), so it is not known which.
 */
export type RegistrationViewer =
  "loading" | "guest" | "attendee" | "staff" | "unknown";

/** Every state of the card (design board "Event registration card, all states"). */
export type RegistrationCardState =
  | { kind: "loading" }
  | { kind: "account_error" }
  | { kind: "standing_error" }
  | { kind: "event_cancelled" }
  | { kind: "event_ended" }
  | { kind: "signed_out" }
  | { kind: "staff" }
  | {
      kind: "registered";
      registration: TicketedRegistrationDto;
      bookedCount: number;
      /** False once registration has closed (CANCELLATION_CLOSED), and for a paid ticket. */
      canCancel: boolean;
      /** When cancelling stops: registration closing, or the event start. */
      cancelUntil: string;
      /**
       * A ticket that was paid for. It cannot be cancelled from here yet (a refund is needed, and
       * the server answers PAID_CANCELLATION_NOT_AVAILABLE_YET), so the card says so instead of
       * offering a button that is always refused.
       */
      paidTicket: boolean;
    }
  | { kind: "checked_in"; registration: TicketedRegistrationDto }
  /** The seat is held while the buyer pays: no ticket yet, one way forward, the checkout page. */
  | { kind: "payment_pending"; payment: RegistrationPaymentDto }
  | { kind: "not_open"; opensAt: string | null; cancelledBefore: boolean }
  | { kind: "closed"; closedAt: string; cancelledBefore: boolean }
  | { kind: "full"; cancelledBefore: boolean }
  | {
      kind: "open";
      closesAt: string;
      paid: boolean;
      /** The user cancelled before: "Register again" (a new ticket code, seats not restored). */
      cancelledBefore: boolean;
      /** An earlier seat hold ran out unpaid: nothing was charged and they may start again. */
      holdEnded: boolean;
    };

/**
 * The 409 codes that say what the card should show, in place of what the page worked out from
 * its (possibly stale) data. The server is the judge: its clock and its seat count win.
 */
const REGISTER_CONFLICTS = [
  "EVENT_CANCELLED",
  "EVENT_ENDED",
  "REGISTRATION_NOT_OPEN",
  "REGISTRATION_CLOSED",
  "EVENT_FULL",
] as const;
type RegisterConflict = (typeof REGISTER_CONFLICTS)[number];

const CANCEL_CONFLICTS = ["CANCELLATION_CLOSED", "ALREADY_CHECKED_IN"] as const;
type CancelConflict = (typeof CANCEL_CONFLICTS)[number];

/**
 * Registration closes at `registrationClosesAt`, or at the event start when none is set. It is
 * also when cancelling stops, for the registration and for every session seat of the event.
 */
export function registrationClosesAt(
  event: Pick<RegistrationCardEvent, "registrationClosesAt" | "startAt">,
): string {
  return event.registrationClosesAt ?? event.startAt;
}

export type RegistrationCardInput = {
  event: RegistrationCardEvent;
  viewer: RegistrationViewer;
  /** Route 2's answer; undefined while it loads (or when it is not asked). */
  standing: MyRegistrationDto | undefined;
  standingFailed: boolean;
  /** The last failure of route 1 / route 3, if any. */
  registerError: ApiError | null;
  cancelError: ApiError | null;
  now: Date;
};

/**
 * Works out what the registration card shows. Checks run in the same order as the server's
 * (cancelled → ended → before the window → after it → paid → full), so the card says what a
 * click would be answered with.
 */
export function registrationCardState({
  event,
  viewer,
  standing,
  standingFailed,
  registerError,
  cancelError,
  now,
}: RegistrationCardInput): RegistrationCardState {
  const registerConflict: RegisterConflict | null = conflictOf(
    registerError,
    REGISTER_CONFLICTS,
  );
  const cancelConflict: CancelConflict | null = conflictOf(
    cancelError,
    CANCEL_CONFLICTS,
  );

  // A cancelled event cancelled every registration too: nothing else matters.
  if (event.status === "cancelled" || registerConflict === "EVENT_CANCELLED") {
    return { kind: "event_cancelled" };
  }
  const ended = isPast(event.endAt, now) || registerConflict === "EVENT_ENDED";

  if (viewer === "loading") return { kind: "loading" };
  if (viewer === "unknown") return { kind: "account_error" };
  // Guests and staff cannot register at all; an ended event says so first.
  if (viewer === "guest")
    return ended ? { kind: "event_ended" } : { kind: "signed_out" };
  if (viewer === "staff")
    return ended ? { kind: "event_ended" } : { kind: "staff" };

  if (standingFailed) return { kind: "standing_error" };
  if (!standing) return { kind: "loading" };

  const { registration } = standing;
  const cancelUntil = registrationClosesAt(event);

  if (hasTicket(registration)) {
    if (cancelConflict === "ALREADY_CHECKED_IN") {
      return { kind: "checked_in", registration };
    }
    const paidTicket = registration.reason === "paid";
    return {
      kind: "registered",
      registration,
      bookedCount: standing.bookedSessionIds.length,
      // A paid ticket needs a refund to be cancelled, which is not built: never offered.
      canCancel:
        !paidTicket && !isPast(cancelUntil, now) && cancelConflict === null,
      cancelUntil,
      paidTicket,
    };
  }

  // A seat held while the buyer pays, and the hold is still running: the way forward is the
  // checkout page. (A hold that has run out falls through: they may start again. An event that
  // has ended also falls through: the checkout page would refuse the payment.)
  const heldPayment =
    registration?.status === "pending_payment" ? registration.payment : null;
  if (heldPayment && !ended && !isPast(heldPayment.expiresAt, now)) {
    return { kind: "payment_pending", payment: heldPayment };
  }
  const holdEnded = registration?.status === "pending_payment";

  // Not registered (never, cancelled, or a hold that ran out): may they register now?
  const cancelledBefore = registration?.status === "cancelled";
  if (ended) return { kind: "event_ended" };

  const opensAt = event.registrationOpensAt;
  if (
    registerConflict === "REGISTRATION_NOT_OPEN" ||
    (opensAt !== null && !isPast(opensAt, now))
  ) {
    return { kind: "not_open", opensAt, cancelledBefore };
  }
  if (registerConflict === "REGISTRATION_CLOSED" || isPast(cancelUntil, now)) {
    return { kind: "closed", closedAt: cancelUntil, cancelledBefore };
  }
  if (registerConflict === "EVENT_FULL" || event.seatsLeft === 0) {
    return { kind: "full", cancelledBefore };
  }
  return {
    kind: "open",
    closesAt: cancelUntil,
    // A paid event: Register holds a seat and goes to the checkout page (a speaker of the event
    // gets in free, with no payment).
    paid: event.ticketPrice > 0,
    cancelledBefore,
    holdEnded,
  };
}

/**
 * The message for a failure that does NOT change the card's state (429, 503, network, a guard
 * conflict): shown above the button, with "Try again". null = the state already says it all.
 */
export function registrationFailureMessage(
  error: ApiError | null,
): string | null {
  if (!error) return null;
  if (
    conflictOf(error, REGISTER_CONFLICTS) ||
    conflictOf(error, CANCEL_CONFLICTS)
  ) {
    return null;
  }
  switch (error.code) {
    case "ALREADY_REGISTERED":
      // Registered in another tab: the standing is read again and shows the ticket.
      return null;
    case "RATE_LIMITED":
      return "You are doing that too often. Wait a moment and try again.";
    case "NETWORK_ERROR":
      return "Could not reach the server. Check your connection and try again.";
    case "REGISTRATION_CHANGED":
      return "Your registration changed while we were cancelling it. Check it and try again.";
    // Paying for a ticket: the server refuses to hold a seat, or to cancel one that is paid for.
    case "ORGANIZER_PAYOUT_UNAVAILABLE":
      return "This organiser cannot take payments right now. Try again later.";
    case "PLATFORM_FEE_NOT_SET":
      return "Paid tickets are not available yet. Try again later.";
    case "CURRENCY_NOT_SUPPORTED":
      return "Tickets in this currency cannot be paid for yet.";
    case "TOO_MANY_OPEN_HOLDS":
      return "You are already paying for several tickets. Finish or cancel one first.";
    case "PAYMENT_PENDING":
      return "Your seat is held while you pay. Finish the payment from the checkout page.";
    case "PAID_CANCELLATION_NOT_AVAILABLE_YET":
      return "Paid tickets cannot be cancelled yet. Contact the organiser.";
    case "UNAUTHENTICATED":
      return "Your session has ended. Sign in again to continue.";
    case "NOT_FOUND":
      return "We could not find that registration any more. The page has been refreshed.";
    default:
      return "The service is busy. Wait a moment and try again.";
  }
}
