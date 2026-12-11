import type { ApiError } from "../../../core/api-client/base-api.service";
import type {
  MyRegistrationDto,
  RegistrationPaymentDto,
} from "../schemas/registrations.schemas";
import { conflictOf, isPast } from "./api-conflict";
import {
  registrationClosesAt,
  registrationFailureMessage,
  type RegistrationViewer,
} from "./registration-card-state";

/** What the booking card needs to know about the session (a part of its public page). */
export type SessionBookingTarget = {
  id: string;
  /** null = not scheduled yet. */
  startAt: string | null;
  /** "in_person" | "online" | "hybrid": only an online session needs no hall. */
  mode: string;
  /** null = no hall assigned (normal for an online session). */
  hallName: string | null;
  /** false = no booking: anyone with an event ticket walks in. */
  requiresRegistration: boolean;
  /** Cents on top of the event ticket; 0 = included. A paid seat adds the platform fee at checkout. */
  price: number;
  /** null = no seat limit (online) or no booking. */
  seatsLeft: number | null;
};

/** What the booking card needs to know about the session's event. */
export type SessionBookingEvent = {
  id: string;
  /** The event's public link: the checkout page lives under it (/events/[slug]/checkout/...). */
  slug: string;
  status: "published" | "cancelled";
  startAt: string;
  registrationClosesAt: string | null;
  timezone: string;
};

/** Every state of the card (design board "Session booking card, all states"). */
export type SessionBookingState =
  | { kind: "loading" }
  | { kind: "account_error" }
  | { kind: "standing_error" }
  | { kind: "event_cancelled" }
  | { kind: "session_cancelled" }
  | { kind: "no_booking_needed" }
  | { kind: "signed_out" }
  | { kind: "staff" }
  | {
      kind: "booked";
      /** False once event registration has closed (CANCELLATION_CLOSED). */
      canCancel: boolean;
      cancelUntil: string;
    }
  /** The seat is held while the buyer pays: one way forward, the checkout page. */
  | { kind: "payment_pending"; payment: RegistrationPaymentDto }
  | { kind: "checked_in" }
  | { kind: "started" }
  /** Bookable later: the organizer has not set the time, or not assigned a hall yet. */
  | { kind: "opens_soon"; reason: "time" | "hall" }
  /** No live event registration: book from it. `cancelledBefore` = it was cancelled. */
  | { kind: "register_first"; cancelledBefore: boolean }
  /** Registration for the event closed, so seats can no longer be booked (the cancel deadline). */
  | { kind: "booking_closed"; closedAt: string }
  | { kind: "speaker" }
  | { kind: "full" }
  | {
      kind: "open";
      cancelUntil: string;
      /** Online: no hall, so no seat limit. */
      unlimited: boolean;
      /** A paid seat: booking holds it and goes on to the checkout page. */
      paid: boolean;
      /** Cents; the platform fee is added at checkout. 0 for a free seat. */
      price: number;
    };

/** 409 codes of route 8 that decide the card's state (the server's clock and seat count win). */
const BOOK_CONFLICTS = [
  "EVENT_CANCELLED",
  "SESSION_CANCELLED",
  "SESSION_NOT_BOOKABLE",
  "SESSION_STARTED",
  "EVENT_REGISTRATION_REQUIRED",
  "SPEAKER_CANNOT_BOOK",
  "REGISTRATION_CLOSED",
  "SESSION_FULL",
] as const;

/** 409 codes of route 9 that decide the card's state. */
const CANCEL_CONFLICTS = ["CANCELLATION_CLOSED", "ALREADY_CHECKED_IN"] as const;

export type SessionBookingInput = {
  session: SessionBookingTarget;
  event: SessionBookingEvent;
  viewer: RegistrationViewer;
  /** Route 2's answer for the session's event; undefined while it loads (or when not asked). */
  standing: MyRegistrationDto | undefined;
  standingFailed: boolean;
  bookError: ApiError | null;
  cancelError: ApiError | null;
  now: Date;
};

/**
 * Works out what the "Book this session" card shows. A seat the user already holds is shown
 * first (they must be able to see and cancel it); otherwise the checks run in the same order as
 * route 8's: event cancelled → session cancelled → no booking needed → started → no hall →
 * no event registration → registration closed → speaker → full. A paid seat is held first (`payment_pending`) and
 * the buyer pays on the checkout page; only the verified payment books it.
 */
export function sessionBookingState({
  session,
  event,
  viewer,
  standing,
  standingFailed,
  bookError,
  cancelError,
  now,
}: SessionBookingInput): SessionBookingState {
  const bookConflict = conflictOf(bookError, BOOK_CONFLICTS);
  const cancelConflict = conflictOf(cancelError, CANCEL_CONFLICTS);

  if (event.status === "cancelled" || bookConflict === "EVENT_CANCELLED") {
    return { kind: "event_cancelled" };
  }
  if (bookConflict === "SESSION_CANCELLED")
    return { kind: "session_cancelled" };
  // Nothing to book for anyone: say so to guests and staff too.
  if (!session.requiresRegistration) return { kind: "no_booking_needed" };

  const started =
    (session.startAt !== null && isPast(session.startAt, now)) ||
    bookConflict === "SESSION_STARTED";

  if (viewer === "loading") return { kind: "loading" };
  // A session that has started is closed for everyone, even when the account is not known (offline).
  if (viewer === "unknown")
    return started ? { kind: "started" } : { kind: "account_error" };
  if (viewer === "guest")
    return started ? { kind: "started" } : { kind: "signed_out" };
  if (viewer === "staff") return { kind: "staff" };

  if (standingFailed) return { kind: "standing_error" };
  if (!standing) return { kind: "loading" };

  const cancelUntil = registrationClosesAt(event);

  if (standing.bookedSessionIds.includes(session.id)) {
    if (cancelConflict === "ALREADY_CHECKED_IN") return { kind: "checked_in" };
    return {
      kind: "booked",
      canCancel: !isPast(cancelUntil, now) && cancelConflict === null,
      cancelUntil,
    };
  }

  // A seat held while the buyer pays, and the hold is still running: the way forward is the
  // checkout page. (A hold that has run out falls through: they may start again. A session that
  // has started also falls through: the checkout page would refuse the payment.)
  const heldPayment = standing.pendingSessionBookings?.find(
    (held) => held.sessionId === session.id,
  )?.payment;
  if (heldPayment && !started && !isPast(heldPayment.expiresAt, now)) {
    return { kind: "payment_pending", payment: heldPayment };
  }

  if (started) return { kind: "started" };
  if (session.startAt === null) return { kind: "opens_soon", reason: "time" };
  if (
    (session.mode !== "online" && session.hallName === null) ||
    bookConflict === "SESSION_NOT_BOOKABLE"
  ) {
    return { kind: "opens_soon", reason: "hall" };
  }

  const { registration } = standing;
  if (
    registration?.status !== "registered" ||
    bookConflict === "EVENT_REGISTRATION_REQUIRED"
  ) {
    return {
      kind: "register_first",
      cancelledBefore: registration?.status === "cancelled",
    };
  }
  // Booking follows the window cancelling uses: it stops when registration for the event closes.
  if (isPast(cancelUntil, now) || bookConflict === "REGISTRATION_CLOSED") {
    return { kind: "booking_closed", closedAt: cancelUntil };
  }
  if (bookConflict === "SPEAKER_CANNOT_BOOK") return { kind: "speaker" };
  if (session.seatsLeft === 0 || bookConflict === "SESSION_FULL") {
    return { kind: "full" };
  }
  return {
    kind: "open",
    cancelUntil,
    unlimited: session.seatsLeft === null,
    paid: session.price > 0,
    price: session.price,
  };
}

/**
 * The message for a failure that does NOT change the card's state (429, 503, network, a guard
 * conflict): shown above the button. null = the state already says it all.
 */
export function bookingFailureMessage(error: ApiError | null): string | null {
  if (!error) return null;
  if (
    conflictOf(error, BOOK_CONFLICTS) ||
    conflictOf(error, CANCEL_CONFLICTS)
  ) {
    return null;
  }
  switch (error.code) {
    case "ALREADY_BOOKED":
      // Booked in another tab: the standing is read again and shows the seat.
      return null;
    case "NOT_FOUND":
      return "This session or your seat could not be found any more. Reload the page.";
    case "BOOKING_CHANGED":
      return "Your seat changed while we were cancelling it. Check it and try again.";
    case "PAYMENT_PENDING":
      return "Your seat is held while you pay. Finish the payment from the checkout page.";
    default:
      return registrationFailureMessage(error);
  }
}
