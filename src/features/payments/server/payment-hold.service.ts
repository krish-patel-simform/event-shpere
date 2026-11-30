import "server-only";
// Direct file import: the core/http barrel also pulls in the route wrapper and cookies.
import { ConflictError } from "../../../core/http/errors";
import type { Payment } from "../../../db/schemas";
import { SEAT_HOLD_MINUTES } from "../constants";
import { PLATFORM_FEE_CURRENCY } from "../schemas/platform-fee.schemas";
import {
  paymentCheckoutRepository,
  type DbTransaction,
  type HoldTarget,
  type PaymentCheckoutRepository,
} from "./payment-checkout.repository";
import {
  paymentRepository,
  type PaymentRepository,
} from "./payment.repository";
import {
  payoutAccountRepository,
  type PayoutAccountRepository,
} from "./payout-account.repository";

/** How long a seat stays held while the buyer pays (the number is shared with the screens). */
export const HOLD_MINUTES = SEAT_HOLD_MINUTES;
/** How many unexpired holds one person may have at once: stops one person holding every seat. */
export const MAX_OPEN_HOLDS = 3;

type HoldInput = {
  userId: string;
  /** The organizer PROFILE that is owed the price (`events.organizer_id`). */
  organizerId: string;
  /** The price in cents, from the event or session row. Never from the client. */
  itemAmount: number;
  /** The event's currency. Only the platform fee's currency (USD) can be sold. */
  currency: string;
  at: Date;
};

export type HoldSeatInput = HoldInput & {
  /** The event registration the ticket is held on. */
  eventRegistrationId: string;
};

export type HoldSessionSeatInput = HoldInput & {
  /** The session registration the seat is held on. */
  sessionRegistrationId: string;
};

export type PaymentHoldDeps = {
  paymentRepository: Pick<PaymentRepository, "findFeeInForce">;
  payoutAccountRepository: Pick<PayoutAccountRepository, "findByOrganizerId">;
  checkoutRepository: Pick<
    PaymentCheckoutRepository,
    | "findPendingForEventRegistration"
    | "findPendingForSessionRegistration"
    | "lockUserHolds"
    | "countOpenHolds"
    | "insertHold"
    | "extendHold"
    | "markCancelled"
  >;
};

/**
 * The seat hold of a paid ticket or a paid session seat, in the database only. Every method runs
 * INSIDE the transaction of the registration service, which already holds the event lock, so two
 * buyers never get the same last seat. It makes no Stripe call (the PaymentIntent is created
 * afterwards, outside the transaction).
 *
 * An event ticket and a session seat follow the SAME rules, and both carry the platform fee in
 * force: the only difference is which registration the payment is for (`HoldTarget`).
 */
export function createPaymentHoldService({
  paymentRepository,
  payoutAccountRepository,
  checkoutRepository,
}: PaymentHoldDeps) {
  /** The open (pending) payment of the registration the target names, if any. */
  function findPending(
    tx: DbTransaction,
    target: HoldTarget,
  ): Promise<Payment | null> {
    return target.kind === "event_ticket"
      ? checkoutRepository.findPendingForEventRegistration(
          tx,
          target.eventRegistrationId,
        )
      : checkoutRepository.findPendingForSessionRegistration(
          tx,
          target.sessionRegistrationId,
        );
  }

  async function findLive(
    tx: DbTransaction,
    target: HoldTarget,
    at: Date,
  ): Promise<Payment | null> {
    const pending = await findPending(tx, target);
    return pending && pending.expiresAt > at ? pending : null;
  }

  async function release(tx: DbTransaction, target: HoldTarget): Promise<void> {
    const pending = await findPending(tx, target);
    if (pending) await checkoutRepository.markCancelled(tx, pending.id);
  }

  /**
   * Holds the seat for 15 minutes and returns the pending payment: the price and the platform fee
   * in force NOW are copied into it (a later price or fee change does not touch it).
   *
   * Refused with 409 when the organizer cannot be paid (no open payout account, paused, or Stripe
   * has not enabled transfers), when no platform fee is set (never sold as 0), when the currency is
   * not the fee's, or when the buyer already has too many open holds.
   *
   * A buyer whose earlier hold ran out but was not released yet gets the SAME payment back with a
   * new end time when nothing changed (so there is still one PaymentIntent for them); if the
   * price, fee or organizer changed, the old payment is cancelled and a new one is made.
   */
  async function hold(
    tx: DbTransaction,
    target: HoldTarget,
    input: HoldInput,
  ): Promise<Payment> {
    const { at } = input;
    const stale = await findPending(tx, target);
    if (stale && stale.expiresAt > at) return stale;

    if (input.currency !== PLATFORM_FEE_CURRENCY) {
      throw new ConflictError(
        "CURRENCY_NOT_SUPPORTED",
        "Tickets in this currency cannot be paid for yet",
      );
    }

    // The organizer's OPEN account. A paused one (disconnected_at) takes no new payments.
    const account = await payoutAccountRepository.findByOrganizerId(
      input.organizerId,
    );
    if (!account || !account.transfersEnabled || account.disconnectedAt) {
      throw new ConflictError(
        "ORGANIZER_PAYOUT_UNAVAILABLE",
        "This organizer cannot take payments right now",
      );
    }

    // No fee row means paying is refused, never silently charged with a 0 fee.
    const fee = await paymentRepository.findFeeInForce(input.currency, at);
    if (!fee) {
      throw new ConflictError(
        "PLATFORM_FEE_NOT_SET",
        "Paid tickets are not available yet",
      );
    }

    // One person's holds take turns. The event lock (taken by the caller) only serializes buyers of
    // the SAME event, so three requests for three events could all count 2 and all pass. After this
    // lock the second request waits for the first to commit, then counts its hold. It is taken
    // after the event lock, always, so no two requests can wait on each other.
    await checkoutRepository.lockUserHolds(tx, input.userId);

    // An expired hold of this same registration is not counted: it no longer holds a seat.
    const open = await checkoutRepository.countOpenHolds(tx, input.userId, at);
    if (open >= MAX_OPEN_HOLDS) {
      throw new ConflictError(
        "TOO_MANY_OPEN_HOLDS",
        "You are already paying for several tickets. Finish or cancel one first",
      );
    }

    const expiresAt = new Date(at.getTime() + HOLD_MINUTES * 60 * 1000);

    if (stale) {
      const unchanged =
        stale.itemAmount === input.itemAmount &&
        stale.platformFeeSettingId === fee.id &&
        stale.platformFeeAmount === fee.feeAmount &&
        stale.currency === input.currency &&
        stale.organizerId === input.organizerId;
      if (unchanged) {
        const extended = await checkoutRepository.extendHold(
          tx,
          stale.id,
          expiresAt,
        );
        if (extended) return extended;
      }
      // Changed, or no longer pending: end the old payment so a new pending one is allowed
      // (one pending payment per registration).
      await checkoutRepository.markCancelled(tx, stale.id);
    }

    return checkoutRepository.insertHold(tx, {
      ...target,
      userId: input.userId,
      organizerId: input.organizerId,
      itemAmount: input.itemAmount,
      platformFeeSettingId: fee.id,
      platformFeeAmount: fee.feeAmount,
      currency: input.currency,
      expiresAt,
    });
  }

  return {
    /**
     * The buyer's open hold on this event registration: pending and not past `expires_at`. Null
     * when there is none (never held, or the hold ran out).
     */
    findLiveHold(
      tx: DbTransaction,
      eventRegistrationId: string,
      at: Date,
    ): Promise<Payment | null> {
      return findLive(tx, { kind: "event_ticket", eventRegistrationId }, at);
    },

    /** The same for a seat in a session. */
    findLiveSessionHold(
      tx: DbTransaction,
      sessionRegistrationId: string,
      at: Date,
    ): Promise<Payment | null> {
      return findLive(tx, { kind: "session_seat", sessionRegistrationId }, at);
    },

    /** Holds an EVENT TICKET (see `hold`). */
    holdSeat(tx: DbTransaction, input: HoldSeatInput): Promise<Payment> {
      return hold(
        tx,
        {
          kind: "event_ticket",
          eventRegistrationId: input.eventRegistrationId,
        },
        input,
      );
    },

    /** Holds a SESSION SEAT (see `hold`): the same rules and the same platform fee. */
    holdSessionSeat(
      tx: DbTransaction,
      input: HoldSessionSeatInput,
    ): Promise<Payment> {
      return hold(
        tx,
        {
          kind: "session_seat",
          sessionRegistrationId: input.sessionRegistrationId,
        },
        input,
      );
    },

    /**
     * Ends the buyer's pending payment of this registration, in the database. Used when the
     * registration stops needing it (the price became free for them, ...). The PaymentIntent on
     * Stripe is not touched here: if it is paid later, the webhook treats it as a late payment.
     */
    releaseHold(tx: DbTransaction, eventRegistrationId: string): Promise<void> {
      return release(tx, { kind: "event_ticket", eventRegistrationId });
    },

    /** The same for a seat in a session. */
    releaseSessionHold(
      tx: DbTransaction,
      sessionRegistrationId: string,
    ): Promise<void> {
      return release(tx, { kind: "session_seat", sessionRegistrationId });
    },
  };
}

export type PaymentHoldService = ReturnType<typeof createPaymentHoldService>;

export const paymentHoldService = createPaymentHoldService({
  paymentRepository,
  payoutAccountRepository,
  checkoutRepository: paymentCheckoutRepository,
});
