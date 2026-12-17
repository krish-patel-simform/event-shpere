import type { Payment, Refund } from "../../../../db/schemas";
import type { DbTransaction } from "../payment-checkout.repository";
import type { PendingRefund } from "../payment-refund.repository";
import {
  createPaymentRefundService,
  INLINE_REFUND_BATCH,
  REFUND_BATCH_SIZE,
  type PaymentRefundDeps,
} from "../payment-refund.service";
import { RefundRejectedError } from "../stripe-payment.gateway";

jest.mock("server-only", () => ({}));
// The service file builds its real instance on import; the real modules would load the database
// client and Stripe. Tests build their own service with fakes. The refusal error is a real class
// the service tests with `instanceof`, so the fake module keeps one.
jest.mock("../payment-refund.repository", () => ({}));
jest.mock("../stripe-webhook-event.repository", () => ({}));
jest.mock("../../../notifications/server", () => ({}));
jest.mock("../stripe-payment.gateway", () => ({
  RefundRejectedError: class RefundRejectedError extends Error {
    constructor(readonly code: string) {
      super(`refused: ${code}`);
    }
  },
}));

const NOW = new Date("2026-11-27T10:00:00.000Z");
const tx = {} as DbTransaction;

const PAYMENT_ID = "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d";
const USER_ID = "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";

/** A paid payment: ₹1,500 price + ₹50 fee = ₹1,550, nothing given back yet. */
const paidPayment = (overrides: Partial<Payment> = {}) =>
  ({
    id: PAYMENT_ID,
    userId: USER_ID,
    stripePaymentIntentId: "pi_1",
    platformFeeAmount: 5_000,
    itemAmount: 150_000,
    totalAmount: 155_000,
    refundedAmount: 0,
    status: "succeeded",
    ...overrides,
  }) as PendingRefund["payment"];

const refundRow = (overrides: Partial<Refund> = {}) =>
  ({
    id: "refund-1",
    paymentId: PAYMENT_ID,
    amount: 150_000,
    reason: "user_cancelled",
    status: "pending",
    stripeRefundId: null,
    failureReason: null,
    refundedAt: null,
    ...overrides,
  }) as Refund;

const pending = (
  refund: Partial<Refund> = {},
  payment: Partial<Payment> = {},
): PendingRefund => ({
  refund: refundRow(refund),
  payment: paidPayment(payment),
});

function setup(items: PendingRefund[] = []) {
  const refundRepository = {
    transaction: jest.fn((work: (tx: DbTransaction) => Promise<unknown>) =>
      work(tx),
    ),
    insertPending: jest
      .fn()
      .mockImplementation(async (_tx, rows: unknown[]) =>
        rows.map((_row, index) => refundRow({ id: `refund-${index + 1}` })),
      ),
    findRefundableForEvent: jest.fn().mockResolvedValue([]),
    findRefundableForSession: jest.fn().mockResolvedValue([]),
    listPending: jest.fn().mockResolvedValue(items),
    findPendingByIds: jest.fn().mockResolvedValue(items),
    attachStripeRefund: jest.fn().mockResolvedValue(true),
    lockById: jest.fn().mockResolvedValue(refundRow()),
    listPendingForPayment: jest.fn().mockResolvedValue([]),
    markSucceeded: jest.fn().mockResolvedValue(true),
    markFailed: jest.fn().mockResolvedValue(true),
    markFailedByStripeId: jest.fn().mockResolvedValue(true),
    lockPaymentByIntent: jest.fn().mockResolvedValue(paidPayment()),
    lockPaymentById: jest.fn().mockResolvedValue(paidPayment()),
    setRefunded: jest.fn().mockResolvedValue(true),
  };
  const gateway = {
    refundFullPayment: jest
      .fn()
      .mockResolvedValue({ id: "re_full", status: "pending" }),
    refundTicketOnly: jest
      .fn()
      .mockResolvedValue({ id: "re_ticket", status: "pending" }),
    retrieveRefund: jest.fn().mockResolvedValue(null),
  };
  const webhookEventRepository = {
    recordInTransaction: jest.fn().mockResolvedValue(true),
  };
  // The buyer's notifications (notifications feature), written when a refund becomes succeeded.
  const notifications = {
    notify: jest
      .fn()
      .mockResolvedValue({ id: "notification-1", channels: ["in_app"] }),
    dispatch: jest.fn().mockResolvedValue(undefined),
  };
  const service = createPaymentRefundService({
    refundRepository,
    gateway,
    webhookEventRepository,
    notifications,
    now: () => NOW,
  } as unknown as PaymentRefundDeps);
  return {
    service,
    refundRepository,
    gateway,
    webhookEventRepository,
    notifications,
  };
}

beforeEach(() => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("owing the money: a user cancels", () => {
  it("owes the PRICE only, as a pending user_cancelled refund, for each paid payment", async () => {
    const { service, refundRepository } = setup();

    await service.queueUserCancel(tx, [
      { id: "pay-ticket", itemAmount: 150_000, status: "succeeded" },
      { id: "pay-seat", itemAmount: 49_900, status: "succeeded" },
    ]);

    expect(refundRepository.insertPending).toHaveBeenCalledWith(tx, [
      { paymentId: "pay-ticket", amount: 150_000, reason: "user_cancelled" },
      { paymentId: "pay-seat", amount: 49_900, reason: "user_cancelled" },
    ]);
  });

  it("owes nothing for a payment that is not plain succeeded (unpaid, or already refunded)", async () => {
    const { service, refundRepository } = setup();

    await service.queueUserCancel(tx, [
      { id: "a", itemAmount: 100, status: "pending" },
      { id: "b", itemAmount: 100, status: "cancelled" },
      { id: "c", itemAmount: 100, status: "partially_refunded" },
      { id: "d", itemAmount: 100, status: "refunded" },
    ]);

    expect(refundRepository.insertPending).toHaveBeenCalledWith(tx, []);
  });

  it("answers only the rows really inserted: a payment that already has a live refund adds nothing", async () => {
    const { service, refundRepository } = setup();
    refundRepository.insertPending.mockResolvedValue([]);

    await expect(
      service.queueUserCancel(tx, [
        { id: "pay-ticket", itemAmount: 150_000, status: "succeeded" },
      ]),
    ).resolves.toEqual([]);
  });
});

describe("owing the money: the organizer cancels", () => {
  it("owes the WHOLE total (price and fee) of every paid ticket and seat of an event", async () => {
    const { service, refundRepository } = setup();
    refundRepository.findRefundableForEvent.mockResolvedValue([
      { id: "pay-1", totalAmount: 155_000 },
      { id: "pay-2", totalAmount: 54_900 },
    ]);

    await expect(
      service.queueOrganizerCancelForEvent(tx, "event-1"),
    ).resolves.toBe(2);

    expect(refundRepository.findRefundableForEvent).toHaveBeenCalledWith(
      tx,
      "event-1",
    );
    expect(refundRepository.insertPending).toHaveBeenCalledWith(tx, [
      { paymentId: "pay-1", amount: 155_000, reason: "organizer_cancelled" },
      { paymentId: "pay-2", amount: 54_900, reason: "organizer_cancelled" },
    ]);
  });

  it("does the same for the paid seats of one session", async () => {
    const { service, refundRepository } = setup();
    refundRepository.findRefundableForSession.mockResolvedValue([
      { id: "pay-9", totalAmount: 54_900 },
    ]);

    await service.queueOrganizerCancelForSession(tx, "session-1");

    expect(refundRepository.findRefundableForSession).toHaveBeenCalledWith(
      tx,
      "session-1",
    );
    expect(refundRepository.insertPending).toHaveBeenCalledWith(tx, [
      { paymentId: "pay-9", amount: 54_900, reason: "organizer_cancelled" },
    ]);
  });

  it("owes nothing, and says 0, when nobody paid", async () => {
    const { service } = setup();

    await expect(
      service.queueOrganizerCancelForEvent(tx, "event-1"),
    ).resolves.toBe(0);
  });
});

describe("owing the money: a payment that cannot be honoured", () => {
  const payment = { id: "pay-late", totalAmount: 155_000 };

  it.each(["seat_unavailable", "duplicate_payment"] as const)(
    "owes the WHOLE total, as a pending %s refund",
    async (reason) => {
      const { service, refundRepository } = setup();

      const rows = await service.queueFullRefund(tx, payment, reason);

      expect(refundRepository.insertPending).toHaveBeenCalledWith(tx, [
        { paymentId: "pay-late", amount: 155_000, reason },
      ]);
      expect(rows).toHaveLength(1);
    },
  );

  it("returns no row when the payment already has a live refund (the unique index skipped it)", async () => {
    const { service, refundRepository } = setup();
    refundRepository.insertPending.mockResolvedValue([]);

    await expect(
      service.queueFullRefund(tx, payment, "seat_unavailable"),
    ).resolves.toEqual([]);
  });
});

describe("paying it: sending a refund to Stripe", () => {
  it.each(["seat_unavailable", "duplicate_payment"] as const)(
    "sends a %s refund as a FULL refund, fee included, like an organizer's",
    async (reason) => {
      const item = pending({ reason, amount: 155_000 });
      const { service, gateway } = setup([item]);

      await service.processPending();

      expect(gateway.refundFullPayment).toHaveBeenCalledWith({
        paymentIntentId: "pi_1",
        paymentId: PAYMENT_ID,
        hasPlatformFee: true,
        idempotencyKey: "refund:refund-1",
      });
      expect(gateway.refundTicketOnly).not.toHaveBeenCalled();
    },
  );

  it("sends an organizer's refund as a FULL refund, with the refund row's own id as the key", async () => {
    const item = pending({ reason: "organizer_cancelled", amount: 155_000 });
    const { service, gateway, refundRepository } = setup([item]);

    const result = await service.processPending();

    expect(gateway.refundFullPayment).toHaveBeenCalledWith({
      paymentIntentId: "pi_1",
      paymentId: PAYMENT_ID,
      hasPlatformFee: true,
      idempotencyKey: "refund:refund-1",
    });
    expect(gateway.refundTicketOnly).not.toHaveBeenCalled();
    expect(refundRepository.attachStripeRefund).toHaveBeenCalledWith(
      "refund-1",
      "re_full",
    );
    expect(result).toMatchObject({ found: 1, requested: 1, errors: 0 });
  });

  it("sends a user's refund as the PRICE only, for the amount on the row", async () => {
    const { service, gateway } = setup([pending()]);

    await service.processPending();

    expect(gateway.refundTicketOnly).toHaveBeenCalledWith({
      paymentIntentId: "pi_1",
      paymentId: PAYMENT_ID,
      amount: 150_000,
      idempotencyKey: "refund:refund-1",
    });
    expect(gateway.refundFullPayment).not.toHaveBeenCalled();
  });

  it("never marks the refund or the payment as refunded just because the create call answered", async () => {
    const { service, refundRepository, gateway } = setup([pending()]);
    gateway.refundTicketOnly.mockResolvedValue({
      id: "re_x",
      status: "succeeded",
    });

    await service.processPending();

    expect(refundRepository.markSucceeded).not.toHaveBeenCalled();
    expect(refundRepository.setRefunded).not.toHaveBeenCalled();
  });

  it("calls Stripe outside any database transaction", async () => {
    const { service, refundRepository } = setup([pending()]);

    await service.processPending();

    expect(refundRepository.transaction).not.toHaveBeenCalled();
  });

  it("marks a refund failed when Stripe refuses it for good, keeping only the code", async () => {
    const { service, gateway, refundRepository } = setup([pending()]);
    gateway.refundTicketOnly.mockRejectedValue(
      new RefundRejectedError("charge_already_refunded"),
    );

    const result = await service.processPending();

    expect(refundRepository.markFailed).toHaveBeenCalledWith(
      "refund-1",
      "charge_already_refunded",
    );
    expect(result).toMatchObject({ failed: 1, errors: 0 });
  });

  it("leaves a refund pending when Stripe is down, and goes on with the next one", async () => {
    const first = pending({ id: "refund-1" });
    const second = pending(
      { id: "refund-2", paymentId: "pay-2" },
      { id: "pay-2" },
    );
    const { service, gateway, refundRepository } = setup([first, second]);
    gateway.refundTicketOnly
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce({ id: "re_2", status: "pending" });

    const result = await service.processPending();

    expect(result).toMatchObject({ found: 2, requested: 1, errors: 1 });
    expect(refundRepository.markFailed).not.toHaveBeenCalled();
    expect(refundRepository.attachStripeRefund).toHaveBeenCalledWith(
      "refund-2",
      "re_2",
    );
  });

  it("never logs a person or a card: only the refund id", async () => {
    const { service, gateway } = setup([pending()]);
    gateway.refundTicketOnly.mockRejectedValue(new Error("network"));
    const log = jest.spyOn(console, "error");

    await service.processPending();

    const printed = JSON.stringify(log.mock.calls);
    expect(printed).toContain("refund-1");
    // No Stripe id and no person: the PaymentIntent id, a user id or an email never appear.
    expect(printed).not.toMatch(/pi_1|user-|@example\./);
  });

  it("marks a refund failed when its payment has no PaymentIntent (it cannot be refunded)", async () => {
    const { service, refundRepository, gateway } = setup([
      pending({}, { stripePaymentIntentId: null }),
    ]);

    await service.processPending();

    expect(gateway.refundTicketOnly).not.toHaveBeenCalled();
    expect(refundRepository.markFailed).toHaveBeenCalledWith(
      "refund-1",
      "no_payment_intent",
    );
  });

  it("looks at a batch at a time, oldest first", async () => {
    const { service, refundRepository } = setup();

    await service.processPending();
    await service.sendSomeNow();

    expect(refundRepository.listPending).toHaveBeenNthCalledWith(
      1,
      REFUND_BATCH_SIZE,
    );
    expect(refundRepository.listPending).toHaveBeenNthCalledWith(
      2,
      INLINE_REFUND_BATCH,
    );
    expect(INLINE_REFUND_BATCH).toBeLessThan(REFUND_BATCH_SIZE);
  });

  it("sendRefunds sends only the refunds it is given", async () => {
    const { service, refundRepository, gateway } = setup([pending()]);

    await service.sendRefunds(["refund-1"]);

    expect(refundRepository.findPendingByIds).toHaveBeenCalledWith([
      "refund-1",
    ]);
    expect(refundRepository.listPending).not.toHaveBeenCalled();
    expect(gateway.refundTicketOnly).toHaveBeenCalledTimes(1);
  });

  it("sendRefunds and sendSomeNow never throw: a cancel that committed must not fail on them", async () => {
    const { service, refundRepository } = setup();
    refundRepository.findPendingByIds.mockRejectedValue(new Error("db down"));
    refundRepository.listPending.mockRejectedValue(new Error("db down"));

    await expect(service.sendRefunds(["refund-1"])).resolves.toMatchObject({
      errors: 1,
    });
    await expect(service.sendSomeNow()).resolves.toBeNull();
  });
});

describe("paying it: a refund Stripe already has", () => {
  const sent = (payment: Partial<Payment> = {}) =>
    pending({ stripeRefundId: "re_1" }, payment);

  it("confirms it when Stripe says it succeeded: the payment is partially refunded by the price", async () => {
    const { service, gateway, refundRepository } = setup([sent()]);
    gateway.retrieveRefund.mockResolvedValue({
      id: "re_1",
      status: "succeeded",
      amount: 150_000,
      failureReason: null,
    });

    const result = await service.processPending();

    expect(gateway.refundTicketOnly).not.toHaveBeenCalled();
    expect(refundRepository.setRefunded).toHaveBeenCalledWith(
      tx,
      PAYMENT_ID,
      150_000,
      "partially_refunded",
    );
    expect(refundRepository.markSucceeded).toHaveBeenCalledWith(
      tx,
      "refund-1",
      NOW,
    );
    expect(result).toMatchObject({ confirmed: 1 });
  });

  it("tells the buyer the refund was processed, linking the payment and the refund, then queues it after the commit", async () => {
    const { service, gateway, notifications } = setup([sent()]);
    const result = { id: "notification-1", channels: ["in_app", "email"] };
    notifications.notify.mockResolvedValue(result);
    gateway.retrieveRefund.mockResolvedValue({
      id: "re_1",
      status: "succeeded",
      amount: 150_000,
      failureReason: null,
    });

    await service.processPending();

    expect(notifications.notify).toHaveBeenCalledTimes(1);
    expect(notifications.notify).toHaveBeenCalledWith(
      {
        userId: USER_ID,
        type: "refund_processed",
        title: "Your refund was processed.",
        body: "$1,500 is on its way back to your original payment method.",
        paymentId: PAYMENT_ID,
        refundId: "refund-1",
      },
      tx,
    );
    expect(notifications.dispatch).toHaveBeenCalledWith([result]);
    expect(notifications.notify.mock.invocationCallOrder[0]).toBeLessThan(
      notifications.dispatch.mock.invocationCallOrder[0],
    );
  });

  it("tells nobody when the webhook already confirmed this refund (the row is no longer pending)", async () => {
    const { service, gateway, refundRepository, notifications } = setup([
      sent(),
    ]);
    refundRepository.lockById.mockResolvedValue(
      refundRow({ status: "succeeded" }),
    );
    gateway.retrieveRefund.mockResolvedValue({
      id: "re_1",
      status: "succeeded",
      amount: 150_000,
      failureReason: null,
    });

    await service.processPending();

    expect(notifications.notify).not.toHaveBeenCalled();
    expect(notifications.dispatch).not.toHaveBeenCalled();
  });

  it("tells nobody when the row was changed by someone else between the read and the write", async () => {
    const { service, gateway, refundRepository, notifications } = setup([
      sent(),
    ]);
    refundRepository.markSucceeded.mockResolvedValue(false);
    gateway.retrieveRefund.mockResolvedValue({
      id: "re_1",
      status: "succeeded",
      amount: 150_000,
      failureReason: null,
    });

    await service.processPending();

    expect(notifications.notify).not.toHaveBeenCalled();
    expect(notifications.dispatch).not.toHaveBeenCalled();
  });

  it("tells nobody when Stripe has not confirmed the refund yet", async () => {
    const { service, gateway, notifications } = setup([sent()]);
    gateway.retrieveRefund.mockResolvedValue({
      id: "re_1",
      status: "pending",
      amount: 150_000,
      failureReason: null,
    });

    await service.processPending();

    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it("makes the payment REFUNDED when the whole total went back", async () => {
    const { service, gateway, refundRepository } = setup([
      pending({
        stripeRefundId: "re_1",
        reason: "organizer_cancelled",
        amount: 155_000,
      }),
    ]);
    gateway.retrieveRefund.mockResolvedValue({
      id: "re_1",
      status: "succeeded",
      amount: 155_000,
      failureReason: null,
    });

    await service.processPending();

    expect(refundRepository.setRefunded).toHaveBeenCalledWith(
      tx,
      PAYMENT_ID,
      155_000,
      "refunded",
    );
  });

  it("never lets the total pass what was paid", async () => {
    const { service, gateway, refundRepository } = setup([sent()]);
    refundRepository.lockPaymentById.mockResolvedValue(
      paidPayment({ refundedAmount: 100_000 }),
    );
    gateway.retrieveRefund.mockResolvedValue({
      id: "re_1",
      status: "succeeded",
      amount: 150_000,
      failureReason: null,
    });

    await service.processPending();

    expect(refundRepository.setRefunded).toHaveBeenCalledWith(
      tx,
      PAYMENT_ID,
      155_000,
      "refunded",
    );
  });

  it("changes nothing when the webhook already confirmed this refund (no double count)", async () => {
    const { service, gateway, refundRepository } = setup([sent()]);
    refundRepository.lockById.mockResolvedValue(
      refundRow({ status: "succeeded" }),
    );
    gateway.retrieveRefund.mockResolvedValue({
      id: "re_1",
      status: "succeeded",
      amount: 150_000,
      failureReason: null,
    });

    await service.processPending();

    expect(refundRepository.setRefunded).not.toHaveBeenCalled();
    expect(refundRepository.markSucceeded).not.toHaveBeenCalled();
  });

  it("marks it failed, with Stripe's reason, when Stripe says it failed", async () => {
    const { service, gateway, refundRepository } = setup([sent()]);
    gateway.retrieveRefund.mockResolvedValue({
      id: "re_1",
      status: "failed",
      amount: 150_000,
      failureReason: "expired_or_canceled_card",
    });

    const result = await service.processPending();

    expect(refundRepository.markFailed).toHaveBeenCalledWith(
      "refund-1",
      "expired_or_canceled_card",
    );
    expect(refundRepository.setRefunded).not.toHaveBeenCalled();
    expect(result).toMatchObject({ failed: 1 });
  });

  it("waits while Stripe still has it on its way, and writes nothing", async () => {
    const { service, gateway, refundRepository } = setup([sent()]);
    gateway.retrieveRefund.mockResolvedValue({
      id: "re_1",
      status: "pending",
      amount: 150_000,
      failureReason: null,
    });

    const result = await service.processPending();

    expect(result).toMatchObject({ waiting: 1 });
    expect(refundRepository.markSucceeded).not.toHaveBeenCalled();
    expect(refundRepository.markFailed).not.toHaveBeenCalled();
  });

  it("marks it failed when Stripe has no such refund any more", async () => {
    const { service, refundRepository } = setup([sent()]);

    await service.processPending();

    expect(refundRepository.markFailed).toHaveBeenCalledWith(
      "refund-1",
      "stripe_refund_missing",
    );
  });
});

describe("charge.refunded", () => {
  const delivery = { eventId: "evt_1", eventType: "charge.refunded" };

  it("records the event id in the same transaction and skips a repeated delivery", async () => {
    const { service, refundRepository, webhookEventRepository } = setup();
    webhookEventRepository.recordInTransaction.mockResolvedValue(false);

    await expect(
      service.applyChargeRefunded(
        { paymentIntentId: "pi_1", amountRefunded: 150_000 },
        delivery,
      ),
    ).resolves.toBe("duplicate");

    expect(webhookEventRepository.recordInTransaction).toHaveBeenCalledWith(
      tx,
      "evt_1",
      "charge.refunded",
    );
    expect(refundRepository.lockPaymentByIntent).not.toHaveBeenCalled();
  });

  describe("the buyer's notification", () => {
    it("tells the buyer once per refund the delivery confirmed, then queues them after the commit", async () => {
      const { service, refundRepository, notifications } = setup();
      refundRepository.listPendingForPayment.mockResolvedValue([
        refundRow({ id: "refund-1", amount: 100_000 }),
        refundRow({ id: "refund-2", amount: 50_000 }),
      ]);
      notifications.notify
        .mockResolvedValueOnce({ id: "n-1", channels: ["in_app"] })
        .mockResolvedValueOnce({ id: "n-2", channels: ["in_app"] });

      await service.applyChargeRefunded(
        { paymentIntentId: "pi_1", amountRefunded: 150_000 },
        delivery,
      );

      expect(notifications.notify).toHaveBeenCalledTimes(2);
      expect(
        notifications.notify.mock.calls.map(([input]) => input.refundId),
      ).toEqual(["refund-1", "refund-2"]);
      expect(notifications.notify).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: USER_ID,
          type: "refund_processed",
          paymentId: PAYMENT_ID,
        }),
        tx,
      );
      expect(notifications.dispatch).toHaveBeenCalledWith([
        { id: "n-1", channels: ["in_app"] },
        { id: "n-2", channels: ["in_app"] },
      ]);
    });

    it("tells the buyer nothing for a repeated delivery (the event id was seen)", async () => {
      const { service, webhookEventRepository, notifications } = setup();
      webhookEventRepository.recordInTransaction.mockResolvedValue(false);

      await expect(
        service.applyChargeRefunded(
          { paymentIntentId: "pi_1", amountRefunded: 150_000 },
          delivery,
        ),
      ).resolves.toBe("duplicate");

      expect(notifications.notify).not.toHaveBeenCalled();
    });

    it("tells nobody about a refund the charge does not yet show back", async () => {
      const { service, refundRepository, notifications } = setup();
      refundRepository.listPendingForPayment.mockResolvedValue([refundRow()]);

      await service.applyChargeRefunded(
        { paymentIntentId: "pi_1", amountRefunded: 100 },
        delivery,
      );

      expect(notifications.notify).not.toHaveBeenCalled();
    });

    it("tells nobody about a refund made without a row (a duplicate payment or no seat)", async () => {
      const { service, notifications } = setup();

      await service.applyChargeRefunded(
        { paymentIntentId: "pi_1", amountRefunded: 155_000 },
        delivery,
      );

      expect(notifications.notify).not.toHaveBeenCalled();
    });

    it("tells nobody for an intent that is not ours", async () => {
      const { service, refundRepository, notifications } = setup();
      refundRepository.lockPaymentByIntent.mockResolvedValue(null);

      await service.applyChargeRefunded(
        { paymentIntentId: "pi_other", amountRefunded: 100 },
        delivery,
      );

      expect(notifications.notify).not.toHaveBeenCalled();
      expect(notifications.dispatch).toHaveBeenCalledWith([]);
    });

    it("queues nothing when the transaction fails", async () => {
      const { service, refundRepository, notifications } = setup();
      refundRepository.listPendingForPayment.mockResolvedValue([refundRow()]);
      refundRepository.setRefunded.mockRejectedValue(
        new Error("database down"),
      );

      await expect(
        service.applyChargeRefunded(
          { paymentIntentId: "pi_1", amountRefunded: 150_000 },
          delivery,
        ),
      ).rejects.toThrow("database down");

      expect(notifications.dispatch).not.toHaveBeenCalled();
    });
  });

  it("sets the payment partially refunded and confirms the pending refund", async () => {
    const { service, refundRepository } = setup();
    refundRepository.listPendingForPayment.mockResolvedValue([refundRow()]);

    await expect(
      service.applyChargeRefunded(
        { paymentIntentId: "pi_1", amountRefunded: 150_000 },
        delivery,
      ),
    ).resolves.toBe("processed");

    expect(refundRepository.lockPaymentByIntent).toHaveBeenCalledWith(
      tx,
      "pi_1",
    );
    expect(refundRepository.setRefunded).toHaveBeenCalledWith(
      tx,
      PAYMENT_ID,
      150_000,
      "partially_refunded",
    );
    expect(refundRepository.markSucceeded).toHaveBeenCalledWith(
      tx,
      "refund-1",
      NOW,
    );
  });

  it("sets the payment refunded when the whole total went back", async () => {
    const { service, refundRepository } = setup();
    refundRepository.listPendingForPayment.mockResolvedValue([
      refundRow({ amount: 155_000, reason: "organizer_cancelled" }),
    ]);

    await service.applyChargeRefunded(
      { paymentIntentId: "pi_1", amountRefunded: 155_000 },
      delivery,
    );

    expect(refundRepository.setRefunded).toHaveBeenCalledWith(
      tx,
      PAYMENT_ID,
      155_000,
      "refunded",
    );
    expect(refundRepository.markSucceeded).toHaveBeenCalled();
  });

  it("only updates the payment for a refund made without a row (a duplicate or no seat)", async () => {
    const { service, refundRepository } = setup();

    await service.applyChargeRefunded(
      { paymentIntentId: "pi_1", amountRefunded: 155_000 },
      delivery,
    );

    expect(refundRepository.setRefunded).toHaveBeenCalledWith(
      tx,
      PAYMENT_ID,
      155_000,
      "refunded",
    );
    expect(refundRepository.markSucceeded).not.toHaveBeenCalled();
  });

  it("never records more than was paid", async () => {
    const { service, refundRepository } = setup();

    await service.applyChargeRefunded(
      { paymentIntentId: "pi_1", amountRefunded: 999_999 },
      delivery,
    );

    expect(refundRepository.setRefunded).toHaveBeenCalledWith(
      tx,
      PAYMENT_ID,
      155_000,
      "refunded",
    );
  });

  it("leaves a refund pending when the charge shows less back than that refund", async () => {
    const { service, refundRepository } = setup();
    refundRepository.listPendingForPayment.mockResolvedValue([
      refundRow({ amount: 155_000 }),
    ]);

    await service.applyChargeRefunded(
      { paymentIntentId: "pi_1", amountRefunded: 50_000 },
      delivery,
    );

    expect(refundRepository.markSucceeded).not.toHaveBeenCalled();
  });

  it("ignores an intent that is not ours, and a charge without an intent", async () => {
    const { service, refundRepository } = setup();
    refundRepository.lockPaymentByIntent.mockResolvedValue(null);

    await expect(
      service.applyChargeRefunded(
        { paymentIntentId: "pi_unknown", amountRefunded: 100 },
        delivery,
      ),
    ).resolves.toBe("ignored");
    await expect(
      service.applyChargeRefunded(
        { paymentIntentId: null, amountRefunded: 100 },
        delivery,
      ),
    ).resolves.toBe("ignored");
    expect(refundRepository.setRefunded).not.toHaveBeenCalled();
  });

  it("does not touch the payment for a charge with nothing refunded", async () => {
    const { service, refundRepository } = setup();

    await service.applyChargeRefunded(
      { paymentIntentId: "pi_1", amountRefunded: 0 },
      delivery,
    );

    expect(refundRepository.setRefunded).not.toHaveBeenCalled();
  });
});

describe("refund.failed", () => {
  const delivery = { eventId: "evt_2", eventType: "refund.failed" };

  it("marks our refund failed with Stripe's reason, and leaves the payment alone", async () => {
    const { service, refundRepository } = setup();

    await expect(
      service.applyRefundFailed(
        { id: "re_1", failureReason: "lost_or_stolen_card" },
        delivery,
      ),
    ).resolves.toBe("processed");

    expect(refundRepository.markFailedByStripeId).toHaveBeenCalledWith(
      tx,
      "re_1",
      "lost_or_stolen_card",
    );
    expect(refundRepository.setRefunded).not.toHaveBeenCalled();
  });

  it("says 'failed' when Stripe gives no reason", async () => {
    const { service, refundRepository } = setup();

    await service.applyRefundFailed(
      { id: "re_1", failureReason: null },
      delivery,
    );

    expect(refundRepository.markFailedByStripeId).toHaveBeenCalledWith(
      tx,
      "re_1",
      "failed",
    );
  });

  it("skips a repeated delivery, and ignores a refund that is not ours", async () => {
    const { service, refundRepository, webhookEventRepository } = setup();
    webhookEventRepository.recordInTransaction.mockResolvedValueOnce(false);

    await expect(
      service.applyRefundFailed({ id: "re_1", failureReason: null }, delivery),
    ).resolves.toBe("duplicate");

    refundRepository.markFailedByStripeId.mockResolvedValue(false);
    await expect(
      service.applyRefundFailed({ id: "re_x", failureReason: null }, delivery),
    ).resolves.toBe("ignored");
  });
});
