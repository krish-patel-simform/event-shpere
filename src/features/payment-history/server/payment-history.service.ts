import "server-only";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
// Direct file imports: the core/http barrel also pulls in the route wrapper and cookies.
import { NotFoundError } from "../../../core/http/errors";
import { describeError } from "../../../core/http/safe-error";
import type {
  PaymentHistoryLineDto,
  PaymentHistoryMeta,
  PaymentHistoryQuery,
} from "../schemas/payment-history.schemas";
import type {
  PaymentReceiptDto,
  ReceiptCardDto,
  ReceiptDto,
  RefundReceiptDto,
} from "../schemas/receipt.schemas";
import {
  paymentHistoryRepository,
  type HistoryLine,
  type PaymentHistoryRepository,
  type PaymentWithItem,
  type RefundWithPayment,
} from "./payment-history.repository";
import { splitRefund } from "../utils/refund-split";
import * as stripeReceiptGateway from "./stripe-receipt.gateway";

type Actor = Pick<CurrentUser, "id">;

export type PaymentHistoryServiceDeps = {
  repository: Pick<
    PaymentHistoryRepository,
    | "listLines"
    | "summarize"
    | "listWaitingHolds"
    | "findPaymentWithItem"
    | "findConfirmedRefund"
    | "listRefundsOfPayment"
  >;
  gateway: Pick<typeof stripeReceiptGateway, "retrieveCardOfPaymentIntent">;
  now?: () => Date;
};

/** Picks fields one by one, so no column added to a table later leaves by accident. */
export function toLineDto(line: HistoryLine): PaymentHistoryLineDto {
  return {
    id: line.id,
    kind: line.kind,
    occurredAt: line.occurredAt.toISOString(),
    title: line.title,
    itemKind: line.itemKind,
    eventTitle: line.eventTitle,
    status: line.status,
    amount: line.amount,
    priceAmount: line.priceAmount,
    feeAmount: line.feeAmount,
    refundReason: line.refundReason,
    refundedAmount: line.refundedAmount,
    refundedAt: line.refundedAt ? line.refundedAt.toISOString() : null,
    pendingRefundAmount: line.pendingRefundAmount,
    failureReason: line.failureReason,
  };
}

export function createPaymentHistoryService({
  repository,
  gateway,
  now = () => new Date(),
}: PaymentHistoryServiceDeps) {
  /**
   * The card of a payment, read from Stripe through its PaymentIntent. A receipt is still worth
   * showing without its card line, so a missing intent or a Stripe outage answers null (the outage
   * is logged without data).
   */
  async function cardOf(
    paymentIntentId: string | null,
  ): Promise<ReceiptCardDto | null> {
    if (!paymentIntentId) return null;
    try {
      return await gateway.retrieveCardOfPaymentIntent(paymentIntentId);
    } catch (error) {
      console.error(
        "[payment-history] could not read the card of a payment:",
        describeError(error),
      );
      return null;
    }
  }

  async function paymentReceipt(
    found: PaymentWithItem,
  ): Promise<PaymentReceiptDto> {
    const { payment } = found;
    // A payment that never succeeded has no receipt: nothing was charged.
    if (
      payment.status !== "succeeded" &&
      payment.status !== "partially_refunded" &&
      payment.status !== "refunded"
    ) {
      throw new NotFoundError("Receipt not found");
    }

    const [refunds, card] = await Promise.all([
      repository.listRefundsOfPayment(payment.id),
      cardOf(payment.stripePaymentIntentId),
    ]);
    return {
      kind: "payment",
      id: payment.id,
      status: payment.status === "succeeded" ? "paid" : payment.status,
      // The check constraint guarantees paid_at on a paid payment.
      paidAt: (payment.paidAt ?? payment.createdAt).toISOString(),
      billedToName: `${found.buyerFirstName} ${found.buyerLastName}`.trim(),
      billedToEmail: found.buyerEmail,
      card,
      organizerName: found.organizerName,
      title: found.title,
      itemKind: payment.kind,
      eventTitle: found.eventTitle,
      priceAmount: payment.itemAmount,
      feeAmount: payment.platformFeeAmount,
      totalAmount: payment.totalAmount,
      // listRefundsOfPayment already leaves out a refund the bank refused.
      refunds: refunds.flatMap((refund) =>
        refund.status === "succeeded" || refund.status === "pending"
          ? [
              {
                id: refund.id,
                amount: refund.amount,
                status: refund.status,
                // A confirmed refund always has its time (check constraint).
                at: (refund.status === "succeeded"
                  ? (refund.refundedAt ?? refund.createdAt)
                  : refund.createdAt
                ).toISOString(),
                includesFee:
                  splitRefund(
                    refund.amount,
                    payment.itemAmount,
                    payment.platformFeeAmount,
                  ).feeReturned > 0,
              },
            ]
          : [],
      ),
    };
  }

  async function refundReceipt(
    found: RefundWithPayment,
    paymentWithItem: PaymentWithItem,
  ): Promise<RefundReceiptDto> {
    const { refund, payment } = found;
    const card = await cardOf(payment.stripePaymentIntentId);
    const { priceRefunded, feeReturned } = splitRefund(
      refund.amount,
      payment.itemAmount,
      payment.platformFeeAmount,
    );

    return {
      kind: "refund",
      id: refund.id,
      requestedAt: refund.createdAt.toISOString(),
      // A confirmed refund always has its time (check constraint).
      refundedAt: (refund.refundedAt ?? refund.createdAt).toISOString(),
      card,
      reason: refund.reason,
      title: paymentWithItem.title,
      itemKind: payment.kind,
      eventTitle: paymentWithItem.eventTitle,
      originalPaymentId: payment.id,
      originalPaidAt: (payment.paidAt ?? payment.createdAt).toISOString(),
      originalPriceAmount: payment.itemAmount,
      originalFeeAmount: payment.platformFeeAmount,
      originalTotalAmount: payment.totalAmount,
      priceRefundedAmount: priceRefunded,
      feeReturnedAmount: feeReturned,
      totalRefundedAmount: refund.amount,
    };
  }

  return {
    /**
     * One page of the signed-in buyer's payments and refunds, with the last-12-months figures and
     * the payments still waiting to be paid. Only the buyer's own: the user id goes into every
     * query.
     */
    async listMyHistory(
      actor: Actor,
      query: PaymentHistoryQuery,
    ): Promise<{ items: PaymentHistoryLineDto[]; meta: PaymentHistoryMeta }> {
      const at = now();
      const [{ lines, total }, summary, holds] = await Promise.all([
        repository.listLines(actor.id, query, at),
        repository.summarize(actor.id, at),
        repository.listWaitingHolds(actor.id, at),
      ]);

      return {
        items: lines.map(toLineDto),
        meta: {
          page: query.page,
          pageSize: query.pageSize,
          total,
          summary,
          waiting: holds.map((hold) => ({
            paymentId: hold.paymentId,
            title: hold.title,
            eventSlug: hold.eventSlug,
            holdEndsAt: hold.holdEndsAt.toISOString(),
          })),
        },
      };
    },

    /**
     * One receipt by its number, which is a payment's or a refund's own id. Someone else's id, an
     * unknown id, a payment that never succeeded and a refund still on its way are all the same
     * 404, so an id can never be probed.
     */
    async getMyReceipt(actor: Actor, id: string): Promise<ReceiptDto> {
      const payment = await repository.findPaymentWithItem(id, actor.id);
      if (payment) return paymentReceipt(payment);

      const refund = await repository.findConfirmedRefund(id, actor.id);
      if (!refund) throw new NotFoundError("Receipt not found");

      const original = await repository.findPaymentWithItem(
        refund.payment.id,
        actor.id,
      );
      if (!original) throw new NotFoundError("Receipt not found");
      return refundReceipt(refund, original);
    },
  };
}

export type PaymentHistoryService = ReturnType<
  typeof createPaymentHistoryService
>;

export const paymentHistoryService = createPaymentHistoryService({
  repository: paymentHistoryRepository,
  gateway: stripeReceiptGateway,
});
