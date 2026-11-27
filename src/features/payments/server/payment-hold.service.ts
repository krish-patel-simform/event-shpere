import "server-only";
// Direct file import: the core/http barrel also pulls in the route wrapper and cookies.
import { ConflictError } from "../../../core/http/errors";
import type { Payment } from "../../../db/schemas";
import { SEAT_HOLD_MINUTES } from "../constants";
import { PLATFORM_FEE_CURRENCY } from "../schemas/platform-fee.schemas";
import {
  paymentCheckoutRepository,
  type DbTransaction,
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

export type HoldSeatInput = {
  userId: string;
  /** The organizer PROFILE that is owed the ticket price (`events.organizer_id`). */
  organizerId: string;
  eventRegistrationId: string;
  /** The ticket price in paise, from the event row. Never from the client. */
  itemAmount: number;
  /** The event's currency. Only the platform fee's currency (INR) can be sold. */
  currency: string;
  at: Date;
};

export type PaymentHoldDeps = {
  paymentRepository: Pick<PaymentRepository, "findFeeInForce">;
  payoutAccountRepository: Pick<PayoutAccountRepository, "findByOrganizerId">;
  checkoutRepository: Pick<
    PaymentCheckoutRepository,
    | "findPendingForEventRegistration"
    | "countOpenHolds"
    | "insertHold"
    | "extendHold"
    | "markCancelled"
  >;
};

/**
 * The seat hold of a paid ticket, in the database only. Every method runs INSIDE the transaction
 * of `registrationService.register`, which already holds the event lock, so two buyers never get
 * the same last seat. It makes no Stripe call (the PaymentIntent is created afterwards, outside
 * the transaction).
 */
export function createPaymentHoldService({
  paymentRepository,
  payoutAccountRepository,
  checkoutRepository,
}: PaymentHoldDeps) {
  return {
    /**
     * The buyer's open hold on this registration: pending and not past `expires_at`. Null when
     * there is none (never held, or the hold ran out).
     */
    async findLiveHold(
      tx: DbTransaction,
      eventRegistrationId: string,
      at: Date,
    ): Promise<Payment | null> {
      const pending = await checkoutRepository.findPendingForEventRegistration(
        tx,
        eventRegistrationId,
      );
      return pending && pending.expiresAt > at ? pending : null;
    },

    /**
     * Holds the seat for 15 minutes and returns the pending payment: the ticket price and the
     * platform fee in force NOW are copied into it (a later price or fee change does not touch it).
     *
     * Refused with 409 when the organizer cannot be paid (no open payout account, paused, or Stripe
     * has not enabled transfers), when no platform fee is set (never sold as 0), when the event's
     * currency is not the fee's, or when the buyer already has too many open holds.
     *
     * A buyer whose earlier hold ran out but was not released yet gets the SAME payment back with a
     * new end time when nothing changed (so there is still one PaymentIntent for them); if the
     * price, fee or organizer changed, the old payment is cancelled and a new one is made.
     */
    async holdSeat(tx: DbTransaction, input: HoldSeatInput): Promise<Payment> {
      const { at } = input;
      const stale = await checkoutRepository.findPendingForEventRegistration(
        tx,
        input.eventRegistrationId,
      );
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

      // An expired hold of this same registration is not counted: it no longer holds a seat.
      const open = await checkoutRepository.countOpenHolds(
        tx,
        input.userId,
        at,
      );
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
        userId: input.userId,
        organizerId: input.organizerId,
        eventRegistrationId: input.eventRegistrationId,
        itemAmount: input.itemAmount,
        platformFeeSettingId: fee.id,
        platformFeeAmount: fee.feeAmount,
        currency: input.currency,
        expiresAt,
      });
    },

    /**
     * Ends the buyer's pending payment of this registration, in the database. Used when the
     * registration stops needing it (the price became free for them, ...). The PaymentIntent on
     * Stripe is not touched here: if it is paid later, the webhook treats it as a late payment.
     */
    async releaseHold(
      tx: DbTransaction,
      eventRegistrationId: string,
    ): Promise<void> {
      const pending = await checkoutRepository.findPendingForEventRegistration(
        tx,
        eventRegistrationId,
      );
      if (pending) await checkoutRepository.markCancelled(tx, pending.id);
    },
  };
}

export type PaymentHoldService = ReturnType<typeof createPaymentHoldService>;

export const paymentHoldService = createPaymentHoldService({
  paymentRepository,
  payoutAccountRepository,
  checkoutRepository: paymentCheckoutRepository,
});
