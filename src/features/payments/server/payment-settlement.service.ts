import "server-only";
// Direct file import: the core/http barrel also pulls in the route wrapper and cookies.
import { describeError } from "../../../core/http/safe-error";
import type { EventRegistration, Payment } from "../../../db/schemas";
import {
  notificationService,
  type NotificationService,
  type NotifyResult,
} from "../../notifications/server";
import {
  eventSeatsRepository,
  type EventSeatsRepository,
} from "./event-seats.repository";
import {
  paymentCheckoutRepository,
  type DbTransaction,
  type PaymentCheckoutRepository,
} from "./payment-checkout.repository";
import { decideSucceeded } from "./payment-confirmation";
import {
  paymentRefundRepository,
  type PaymentRefundRepository,
} from "./payment-refund.repository";
import {
  paymentRefundService,
  type PaymentRefundService,
} from "./payment-refund.service";
import * as stripePaymentGateway from "./stripe-payment.gateway";
import type { PaymentIntentView } from "./stripe-payment.gateway";
import {
  stripeWebhookEventRepository,
  type StripeWebhookEventRepository,
} from "./stripe-webhook-event.repository";

/**
 * Who is telling us the intent succeeded:
 * - `webhook`: Stripe's own event. Its id is recorded in the same transaction as the change, so a
 *   repeated delivery is skipped, and a failed refund takes the id out again so Stripe retries.
 * - `sync`: our own question to Stripe ("did it succeed?") when the webhook is late or lost. It has
 *   no event id: every rule below is a check of the CURRENT state, so asking twice, or at the same
 *   time as the webhook, changes nothing the second time.
 */
export type SettleSource =
  { kind: "webhook"; eventId: string; eventType: string } | { kind: "sync" };

/**
 * What happened:
 * - `processed`: something changed (a ticket was issued) or the intent needed nothing.
 * - `refunded`: money was given back (no seat, a duplicate, or an intent with no ticket).
 * - `duplicate`: this webhook event id was already handled.
 * - `ignored`: not ours (an unknown payment, or a payment that lost its registration).
 */
export type SettleOutcome = "processed" | "refunded" | "duplicate" | "ignored";

export type PaymentSettlementDeps = {
  checkoutRepository: Pick<
    PaymentCheckoutRepository,
    | "transaction"
    | "findForWebhook"
    | "lockEvent"
    | "lockById"
    | "findRegistrationStatus"
    | "markSucceeded"
    | "registerAfterPayment"
    | "cancelPendingRegistration"
    | "hasEarlierSucceededPayment"
    | "findSessionRegistrationStatus"
    | "findSessionIdOfRegistration"
    | "findSessionFacts"
    | "findUserEventRegistrationStatus"
    | "registerSessionAfterPayment"
    | "cancelPendingSessionRegistration"
  >;
  seats: Pick<
    EventSeatsRepository,
    "countSeatsTaken" | "countSessionSeatsTaken"
  >;
  /** Asked whether a refund is already owed, so a late delivery never refunds twice. */
  refundRepository: Pick<PaymentRefundRepository, "hasLiveRefund">;
  /** Owes the money back inside the transaction, and sends it after the commit. */
  refunds: Pick<PaymentRefundService, "queueFullRefund" | "sendRefunds">;
  webhookEventRepository: Pick<
    StripeWebhookEventRepository,
    "recordInTransaction" | "forget"
  >;
  gateway: Pick<typeof stripePaymentGateway, "refundFullPayment">;
  /**
   * The person's notifications (the notifications feature): the moment a paid ticket becomes
   * `registered`, the buyer is told, written in the SAME transaction as the ticket.
   */
  notifications: Pick<NotificationService, "notify" | "dispatch">;
  now?: () => Date;
};

/** What the transaction decided, so the Stripe call (if any) can happen AFTER it committed. */
type Applied =
  | { kind: "duplicate" }
  | { kind: "ignored" }
  | { kind: "done" }
  | {
      /** A `refunds` row was inserted in the transaction (none when one was already owed). */
      kind: "refund_queued";
      refundIds: string[];
    }
  | {
      /** The money of a stray intent: no row of ours owes it, so it goes back right away. */
      kind: "refund_stray";
      hasPlatformFee: boolean;
      /** Same key on a retry = one refund, however often this runs. */
      idempotencyKey: string;
    };

/** The event row `lockEvent` answers: what the decision needs of the event. */
type LockedEvent = NonNullable<
  Awaited<ReturnType<PaymentCheckoutRepository["lockEvent"]>>
>;

/**
 * What a payment pays for, read under the locks: the registration (of an event ticket or of a
 * session seat) with every fact `decideSucceeded` needs, and the two writes the decision can ask
 * for. Written once here so the rules of the money flow are NOT repeated per kind.
 */
type Target = {
  registrationId: string;
  registrationStatus: EventRegistration["status"];
  eventOpen: boolean;
  seatFree: boolean;
  earlierPaymentSucceeded: boolean;
  /** The seat becomes `registered` (from pending_payment, or cancelled for a late payment). */
  register: (tx: DbTransaction, at: Date) => Promise<void>;
  /** The held seat is let go (pending_payment -> cancelled). */
  cancelPending: (tx: DbTransaction, at: Date) => Promise<void>;
};

export function createPaymentSettlementService({
  checkoutRepository,
  seats,
  refundRepository,
  refunds,
  webhookEventRepository,
  gateway,
  notifications,
  now = () => new Date(),
}: PaymentSettlementDeps) {
  /** For the logs: the event id when there is one, never anything personal. */
  const sourceOf = (source: SettleSource) =>
    source.kind === "webhook" ? { eventId: source.eventId } : { sync: true };

  /**
   * Reads the registration a payment pays for, inside the transaction that holds the event lock.
   * Null when the payment lost its registration (or its session), which the caller treats as
   * "not ours".
   *
   * An event ticket: open = the event is published and not over; room = the event's capacity.
   * A session seat: open also needs the session scheduled and NOT started yet (booking stops
   * there, so money for it goes back) and the buyer's own event ticket still `registered`; room =
   * the hall's capacity (an online session has no limit).
   */
  async function loadTarget(
    tx: DbTransaction,
    payment: Payment,
    eventRow: LockedEvent,
    at: Date,
  ): Promise<Target | null> {
    const eventOpen = eventRow.status === "published" && eventRow.endAt > at;

    if (payment.eventRegistrationId) {
      const registrationId = payment.eventRegistrationId;
      const registrationStatus =
        await checkoutRepository.findRegistrationStatus(tx, registrationId);
      if (!registrationStatus) return null;
      // No limit means a seat is always free. Otherwise count the others, never this one.
      const seatFree =
        eventRow.capacity === null ||
        (await seats.countSeatsTaken(tx, eventRow.id, at, {
          excludeRegistrationId: registrationId,
        })) < eventRow.capacity;
      // Only a payment that is ALREADY succeeded on a registered ticket needs to know whether it
      // is the real one or a duplicate whose refund is being retried.
      const earlierPaymentSucceeded =
        payment.status === "succeeded" && registrationStatus === "registered"
          ? await checkoutRepository.hasEarlierSucceededPayment(
              tx,
              registrationId,
              payment,
            )
          : false;
      return {
        registrationId,
        registrationStatus,
        eventOpen,
        seatFree,
        earlierPaymentSucceeded,
        register: async (inner, when) => {
          await checkoutRepository.registerAfterPayment(
            inner,
            registrationId,
            when,
          );
        },
        cancelPending: async (inner, when) => {
          await checkoutRepository.cancelPendingRegistration(
            inner,
            registrationId,
            when,
          );
        },
      };
    }

    if (payment.sessionRegistrationId) {
      const registrationId = payment.sessionRegistrationId;
      const registrationStatus =
        await checkoutRepository.findSessionRegistrationStatus(
          tx,
          registrationId,
        );
      const sessionId = await checkoutRepository.findSessionIdOfRegistration(
        tx,
        registrationId,
      );
      const session = sessionId
        ? await checkoutRepository.findSessionFacts(tx, sessionId)
        : null;
      if (!registrationStatus || !session) return null;

      // A session seat is only for someone who still holds the event ticket.
      const ticketStatus =
        await checkoutRepository.findUserEventRegistrationStatus(
          tx,
          eventRow.id,
          payment.userId,
        );
      const sessionOpen =
        eventOpen &&
        ticketStatus === "registered" &&
        session.status === "scheduled" &&
        session.startAt !== null &&
        session.startAt > at;
      const seatFree =
        session.hallCapacity === null ||
        (await seats.countSessionSeatsTaken(tx, session.id, at, {
          excludeRegistrationId: registrationId,
        })) < session.hallCapacity;
      const earlierPaymentSucceeded =
        payment.status === "succeeded" && registrationStatus === "registered"
          ? await checkoutRepository.hasEarlierSucceededPayment(
              tx,
              registrationId,
              payment,
              "session_seat",
            )
          : false;
      return {
        registrationId,
        registrationStatus,
        eventOpen: sessionOpen,
        seatFree,
        earlierPaymentSucceeded,
        register: async (inner, when) => {
          await checkoutRepository.registerSessionAfterPayment(
            inner,
            registrationId,
            when,
          );
        },
        cancelPending: async (inner, when) => {
          await checkoutRepository.cancelPendingSessionRegistration(
            inner,
            registrationId,
            when,
          );
        },
      };
    }

    return null;
  }

  return {
    /**
     * An intent of ours succeeded. In ONE transaction: lock the event, then the payment (the order
     * `register` uses, so they never deadlock), read the facts, decide (`decideSucceeded`) and
     * write. A refund is the only thing that needs Stripe, and that happens after the commit:
     * Stripe is never called inside a database transaction.
     *
     * `paymentId` is OUR id (from the metadata of a webhook, or from our own row for a sync); the
     * row is read again under the locks and the intent id and amounts are checked against it.
     *
     * Money that must go back (no seat, a duplicate) is OWED inside the transaction as a `pending`
     * `refunds` row, then sent best effort after the commit. If Stripe fails, nothing is lost and
     * nothing throws: the refund job sends the row later, whichever source (webhook or sync) found
     * the payment. Only a stray intent, which has no row of ours, is refunded directly and throws
     * on failure (the webhook's event id is taken out of the log so Stripe's retry repeats it).
     */
    async settleSucceeded(input: {
      intent: PaymentIntentView;
      paymentId: string;
      source: SettleSource;
    }): Promise<SettleOutcome> {
      const { intent, paymentId, source } = input;

      // Which event to lock first. Read again under the locks below.
      const found = await checkoutRepository.findForWebhook(paymentId);
      if (!found) {
        console.error("[payments] settle: payment for an intent is unknown", {
          ...sourceOf(source),
        });
        return "ignored";
      }
      const at = now();
      // Set inside the transaction when the ticket is issued; handed to the queues after the commit.
      let confirmation: NotifyResult | undefined;

      const applied = await checkoutRepository.transaction(
        async (tx): Promise<Applied> => {
          // The idempotency gate (webhook only). In this transaction, so a failure below rolls it
          // back too and Stripe's retry is processed instead of skipped.
          if (
            source.kind === "webhook" &&
            !(await webhookEventRepository.recordInTransaction(
              tx,
              source.eventId,
              source.eventType,
            ))
          ) {
            return { kind: "duplicate" };
          }

          const eventRow = await checkoutRepository.lockEvent(
            tx,
            found.eventId,
          );
          const payment = await checkoutRepository.lockById(tx, paymentId);
          // The registration (of the ticket or of the session seat) and every fact about it.
          const target =
            eventRow && payment
              ? await loadTarget(tx, payment, eventRow, at)
              : null;
          if (!eventRow || !payment || !target) {
            console.error("[payments] settle: payment lost its registration", {
              paymentId,
            });
            return { kind: "ignored" };
          }

          // Only a payment that is already paid can have a refund on its way. The lookup runs
          // under the payment's lock, so a cancel's refund row is either visible here or the
          // cancel waits for this transaction.
          const hasLiveRefund =
            payment.status === "succeeded"
              ? await refundRepository.hasLiveRefund(tx, paymentId)
              : false;

          const decision = decideSucceeded({
            payment,
            intent,
            registrationStatus: target.registrationStatus,
            earlierPaymentSucceeded: target.earlierPaymentSucceeded,
            hasLiveRefund,
            eventOpen: target.eventOpen,
            seatFree: target.seatFree,
            at,
          });

          switch (decision.kind) {
            case "nothing_to_do":
              return { kind: "done" };

            case "stray_intent":
              // An intent that is not the payment's own, and it collected nothing.
              console.error("[payments] settle: a stray intent succeeded", {
                paymentId,
                ...sourceOf(source),
              });
              return { kind: "done" };

            case "amount_mismatch":
              // Never turned into a ticket, never refunded by itself. Left for an admin: the
              // numbers are in the log.
              console.error("[payments] settle: amount does not match", {
                paymentId,
                ...sourceOf(source),
                expected: payment.totalAmount,
                received: intent.amountReceived,
                expectedFee: payment.platformFeeAmount,
                receivedFee: intent.applicationFeeAmount,
              });
              return { kind: "done" };

            case "confirm":
              // From pending (normal) or cancelled (a late payment that takes the seat back).
              await checkoutRepository.markSucceeded(tx, paymentId, at, [
                "pending",
                "cancelled",
              ]);
              await target.register(tx, at);
              // The ticket was issued just now (every repeat ends in `nothing_to_do` or a
              // refund above, never here), so this runs once per ticket, however often Stripe
              // delivers the event or the sync asks. Written in this transaction: no ticket
              // without its notification, and the other way round. A session seat is not a
              // notification of the matrix (and has no event registration to link), so only the
              // event ticket tells the buyer.
              if (payment.eventRegistrationId) {
                confirmation = await notifications.notify(
                  {
                    userId: payment.userId,
                    type: "registration_confirmed",
                    title: `You're registered for ${eventRow.title}.`,
                    body: "Your payment went through and your ticket is ready in My tickets.",
                    eventId: eventRow.id,
                    registrationId: payment.eventRegistrationId,
                    paymentId: payment.id,
                  },
                  tx,
                );
              }

              return { kind: "done" };

            case "refund":
              // The money is ours to give back: record that it arrived and keep the seat OFF the
              // registration.
              if (payment.status !== "succeeded") {
                await checkoutRepository.markSucceeded(tx, paymentId, at, [
                  "pending",
                  "cancelled",
                ]);
              }
              await target.cancelPending(tx, at);
              // Owe the money in THIS transaction: payment, seat and debt commit together, so a
              // Stripe outage later cannot leave a paid, ticketless buyer with no refund.
              return {
                kind: "refund_queued",
                refundIds: (
                  await refunds.queueFullRefund(tx, payment, "seat_unavailable")
                ).map((row) => row.id),
              };

            case "refund_extra":
              if (decision.reason === "duplicate") {
                // A second payment for a ticket that is already there. Record that the money
                // arrived on THIS payment, and leave the registration exactly as it is.
                console.error("[payments] settle: a duplicate payment", {
                  paymentId,
                  ...sourceOf(source),
                });
                if (payment.status !== "succeeded") {
                  await checkoutRepository.markSucceeded(tx, paymentId, at, [
                    "pending",
                    "cancelled",
                  ]);
                }
                return {
                  kind: "refund_queued",
                  refundIds: (
                    await refunds.queueFullRefund(
                      tx,
                      payment,
                      "duplicate_payment",
                    )
                  ).map((row) => row.id),
                };
              }
              // An old or replaced intent of the payment got paid. The row belongs to ANOTHER
              // intent, so it is not touched: only this intent's money goes back, keyed by it.
              console.error("[payments] settle: a stray intent was paid", {
                paymentId,
                ...sourceOf(source),
              });
              return {
                kind: "refund_stray",
                hasPlatformFee: (intent.applicationFeeAmount ?? 0) > 0,
                idempotencyKey: `refund:${intent.id}:stray`,
              };
          }
        },
      );

      // The transaction committed: only now may the notification's jobs be queued (a worker would
      // not find the row before). Never throws, so a Redis outage cannot undo or fail a payment.
      if (confirmation) await notifications.dispatch([confirmation]);

      if (applied.kind === "duplicate") return "duplicate";
      if (applied.kind === "ignored") return "ignored";
      if (applied.kind === "done") return "processed";

      if (applied.kind === "refund_queued") {
        // The refund is already owed in the database. Sending it now is best effort and never
        // throws: if Stripe fails, the row stays `pending` and the refund job sends it later.
        if (applied.refundIds.length > 0) {
          await refunds.sendRefunds(applied.refundIds);
        }
        return "refunded";
      }

      // A stray intent has no row of its own to owe, so its money goes back right here. The key is
      // built from the intent's id, so it can never be refunded twice, however often this runs.
      try {
        await gateway.refundFullPayment({
          paymentIntentId: intent.id,
          paymentId,
          hasPlatformFee: applied.hasPlatformFee,
          idempotencyKey: applied.idempotencyKey,
        });
      } catch (error) {
        console.error(
          "[payments] settle: a refund failed:",
          describeError(error),
        );
        if (source.kind === "webhook") {
          // Take the event out of the log so Stripe's retry runs and repeats only the refund.
          try {
            await webhookEventRepository.forget(source.eventId);
          } catch (forgetError) {
            console.error(
              "[payments] settle: could not allow a retry:",
              describeError(forgetError),
            );
          }
        }
        throw error;
      }
      return "refunded";
    },
  };
}

export type PaymentSettlementService = ReturnType<
  typeof createPaymentSettlementService
>;

export const paymentSettlementService = createPaymentSettlementService({
  checkoutRepository: paymentCheckoutRepository,
  seats: eventSeatsRepository,
  refundRepository: paymentRefundRepository,
  refunds: paymentRefundService,
  webhookEventRepository: stripeWebhookEventRepository,
  gateway: stripePaymentGateway,
  notifications: notificationService,
});
