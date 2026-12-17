import type { Payment } from "../../../../db/schemas";
import type { DbTransaction } from "../payment-checkout.repository";
import {
  createPaymentWebhookService,
  type PaymentWebhookDeps,
} from "../payment-webhook.service";
import type {
  PaymentIntentView,
  VerifiedPaymentEvent,
} from "../stripe-payment.gateway";

jest.mock("server-only", () => ({}));
// The service file builds its real instance on import; the real modules would load the database
// client, the env settings and Stripe. Tests build their own service with fakes.
jest.mock("../../../../config/env", () => ({
  env: { STRIPE_PAYMENT_WEBHOOK_SECRET: "whsec_unit" },
}));
jest.mock("../payment-checkout.repository", () => ({}));
jest.mock("../event-seats.repository", () => ({}));
jest.mock("../payment-refund.repository", () => ({}));
jest.mock("../stripe-payment.gateway", () => ({}));
jest.mock("../stripe-webhook-event.repository", () => ({}));
jest.mock("../../../notifications/server", () => ({}));

const NOW = new Date("2026-11-26T10:00:00.000Z");
const MINUTE = 60 * 1000;
const tx = {} as DbTransaction;

const PAYMENT_ID = "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d";
const REGISTRATION_ID = "3c4d5e6f-7a8b-4c9d-8e0f-2a3b4c5d6e7f";
const EVENT_ID = "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10";
const RAW = '{"id":"evt_1"}';
const SIG = "t=1,v1=abc";

const payment = (overrides: Partial<Payment> = {}): Payment =>
  ({
    id: PAYMENT_ID,
    userId: "user-1",
    organizerId: "org-1",
    kind: "event_ticket",
    eventRegistrationId: REGISTRATION_ID,
    sessionRegistrationId: null,
    itemAmount: 150_000,
    platformFeeSettingId: "fee-1",
    platformFeeAmount: 5_000,
    totalAmount: 155_000,
    currency: "INR",
    stripePaymentIntentId: "pi_1",
    status: "pending",
    failureReason: null,
    refundedAmount: 0,
    expiresAt: new Date(NOW.getTime() + 10 * MINUTE),
    paidAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }) as Payment;

const intent = (
  overrides: Partial<PaymentIntentView> = {},
): PaymentIntentView => ({
  id: "pi_1",
  status: "succeeded",
  amount: 155_000,
  amountReceived: 155_000,
  currency: "inr",
  customerId: "cus_1",
  applicationFeeAmount: 5_000,
  destinationAccountId: "acct_1",
  metadata: { paymentId: PAYMENT_ID },
  clientSecret: null,
  lastError: null,
  ...overrides,
});

const event = (
  type: string,
  intentOverrides: Partial<PaymentIntentView> | null = {},
): VerifiedPaymentEvent => ({
  id: "evt_1",
  type,
  paymentIntent: intentOverrides === null ? null : intent(intentOverrides),
  charge: null,
  refund: null,
});

const publishedEvent = {
  id: EVENT_ID,
  title: "Cloud Native Day",
  status: "published" as const,
  endAt: new Date(NOW.getTime() + 24 * 60 * MINUTE),
  capacity: 100 as number | null,
  organizerId: "org-1",
};

function setup(
  verified: VerifiedPaymentEvent = event("payment_intent.succeeded"),
) {
  const checkoutRepository = {
    transaction: jest.fn((work: (tx: DbTransaction) => Promise<unknown>) =>
      work(tx),
    ),
    findForWebhook: jest
      .fn()
      .mockResolvedValue({ payment: payment(), eventId: EVENT_ID }),
    lockEvent: jest.fn().mockResolvedValue(publishedEvent),
    lockById: jest.fn().mockResolvedValue(payment()),
    findRegistrationStatus: jest.fn().mockResolvedValue("pending_payment"),
    markSucceeded: jest
      .fn()
      .mockResolvedValue(payment({ status: "succeeded" })),
    registerAfterPayment: jest.fn().mockResolvedValue({}),
    cancelPendingRegistration: jest.fn().mockResolvedValue({}),
    // Is there an earlier succeeded payment on the same registration? Not unless a test says so.
    hasEarlierSucceededPayment: jest.fn().mockResolvedValue(false),
    recordFailure: jest.fn().mockResolvedValue(true),
  };
  const seats = { countSeatsTaken: jest.fn().mockResolvedValue(0) };
  const webhookEventRepository = {
    recordInTransaction: jest.fn().mockResolvedValue(true),
    forget: jest.fn().mockResolvedValue(undefined),
  };
  const gateway = {
    verifyPaymentEvent: jest.fn().mockReturnValue(verified),
    refundFullPayment: jest
      .fn()
      .mockResolvedValue({ id: "re_1", status: "pending" }),
  };
  // The money going back: its own rules are tested with the refund service.
  const refunds = {
    applyChargeRefunded: jest.fn().mockResolvedValue("processed"),
    applyRefundFailed: jest.fn().mockResolvedValue("processed"),
    queueFullRefund: jest.fn().mockResolvedValue([{ id: "rf_1" }]),
    sendRefunds: jest.fn().mockResolvedValue(undefined),
  };
  const refundRepository = {
    hasLiveRefund: jest.fn().mockResolvedValue(false),
  };
  // The buyer's notification (notifications feature), written with the ticket.
  const notifications = {
    notify: jest
      .fn()
      .mockResolvedValue({ id: "notification-1", channels: ["in_app"] }),
    dispatch: jest.fn().mockResolvedValue(undefined),
  };
  const service = createPaymentWebhookService({
    checkoutRepository,
    seats,
    webhookEventRepository,
    refundRepository,
    gateway,
    refunds,
    notifications,
    secret: "whsec_unit",
    now: () => NOW,
  } as unknown as PaymentWebhookDeps);
  return {
    service,
    checkoutRepository,
    seats,
    webhookEventRepository,
    refundRepository,
    gateway,
    refunds,
    notifications,
  };
}

type Ctx = ReturnType<typeof setup>;

/** Nothing about the payment or the registration was written. */
function expectNoWrites(ctx: Ctx) {
  expect(ctx.checkoutRepository.markSucceeded).not.toHaveBeenCalled();
  expect(ctx.checkoutRepository.registerAfterPayment).not.toHaveBeenCalled();
  expect(
    ctx.checkoutRepository.cancelPendingRegistration,
  ).not.toHaveBeenCalled();
  expect(ctx.checkoutRepository.recordFailure).not.toHaveBeenCalled();
  expect(ctx.gateway.refundFullPayment).not.toHaveBeenCalled();
}

beforeEach(() => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
  jest.spyOn(console, "info").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("handle: the delivery itself", () => {
  it("answers 503 WEBHOOK_NOT_CONFIGURED without a secret, touching nothing", async () => {
    const ctx = setup();
    const service = createPaymentWebhookService({
      checkoutRepository: ctx.checkoutRepository,
      seats: ctx.seats,
      webhookEventRepository: ctx.webhookEventRepository,
      gateway: ctx.gateway,
      secret: undefined,
    } as unknown as PaymentWebhookDeps);

    await expect(service.handle(RAW, SIG)).rejects.toMatchObject({
      status: 503,
      code: "WEBHOOK_NOT_CONFIGURED",
    });
    expect(ctx.gateway.verifyPaymentEvent).not.toHaveBeenCalled();
    expect(ctx.checkoutRepository.transaction).not.toHaveBeenCalled();
  });

  it("answers 400 for a wrong signature, never saying why, and touches nothing", async () => {
    const ctx = setup();
    ctx.gateway.verifyPaymentEvent.mockImplementation(() => {
      throw new Error("No signatures found matching the expected signature");
    });

    await expect(ctx.service.handle(RAW, SIG)).rejects.toMatchObject({
      status: 400,
      message: "Invalid webhook signature",
    });
    expect(ctx.checkoutRepository.transaction).not.toHaveBeenCalled();
    expect(
      ctx.webhookEventRepository.recordInTransaction,
    ).not.toHaveBeenCalled();
  });

  it("verifies the raw body with the secret, exactly as it arrived", async () => {
    const ctx = setup();

    await ctx.service.handle(RAW, SIG);

    expect(ctx.gateway.verifyPaymentEvent).toHaveBeenCalledWith(
      RAW,
      SIG,
      "whsec_unit",
    );
  });

  it.each([
    "payment_intent.canceled",
    "payment_intent.created",
    "charge.refunded",
    "customer.created",
  ])("ignores %s without opening a transaction", async (type) => {
    const ctx = setup(event(type));

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("ignored");
    expect(ctx.checkoutRepository.transaction).not.toHaveBeenCalled();
  });
});

describe("payment_intent.succeeded: the normal payment", () => {
  it("issues the ticket: the payment succeeds and the registration is registered, at the time of payment", async () => {
    const ctx = setup();

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("processed");

    expect(ctx.checkoutRepository.markSucceeded).toHaveBeenCalledWith(
      tx,
      PAYMENT_ID,
      NOW,
      ["pending", "cancelled"],
    );
    expect(ctx.checkoutRepository.registerAfterPayment).toHaveBeenCalledWith(
      tx,
      REGISTRATION_ID,
      NOW,
    );
    expect(ctx.gateway.refundFullPayment).not.toHaveBeenCalled();
  });

  it("tells the buyer their ticket is confirmed, in the transaction of the ticket", async () => {
    const ctx = setup();

    await ctx.service.handle(RAW, SIG);

    expect(ctx.notifications.notify).toHaveBeenCalledTimes(1);
    expect(ctx.notifications.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: "user-1",
        type: "registration_confirmed",
        title: "You're registered for Cloud Native Day.",
        eventId: EVENT_ID,
        registrationId: REGISTRATION_ID,
        paymentId: PAYMENT_ID,
      }),
      tx,
    );
  });

  it("does not notify twice when Stripe delivers the same event again", async () => {
    const ctx = setup();
    ctx.webhookEventRepository.recordInTransaction.mockResolvedValue(false);

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("duplicate");

    expect(ctx.notifications.notify).not.toHaveBeenCalled();
  });

  it("records the event id in the SAME transaction, before anything else", async () => {
    const ctx = setup();

    await ctx.service.handle(RAW, SIG);

    expect(ctx.checkoutRepository.transaction).toHaveBeenCalledTimes(1);
    expect(ctx.webhookEventRepository.recordInTransaction).toHaveBeenCalledWith(
      tx,
      "evt_1",
      "payment_intent.succeeded",
    );
    const record =
      ctx.webhookEventRepository.recordInTransaction.mock
        .invocationCallOrder[0];
    expect(record).toBeLessThan(
      ctx.checkoutRepository.lockEvent.mock.invocationCallOrder[0],
    );
  });

  it("locks the event BEFORE the payment, the same order register uses, so they cannot deadlock", async () => {
    const ctx = setup();

    await ctx.service.handle(RAW, SIG);

    expect(ctx.checkoutRepository.lockEvent).toHaveBeenCalledWith(tx, EVENT_ID);
    expect(ctx.checkoutRepository.lockById).toHaveBeenCalledWith(
      tx,
      PAYMENT_ID,
    );
    expect(
      ctx.checkoutRepository.lockEvent.mock.invocationCallOrder[0],
    ).toBeLessThan(ctx.checkoutRepository.lockById.mock.invocationCallOrder[0]);
  });

  it("counts the OTHER seats only, never the registration it is deciding about", async () => {
    const ctx = setup();

    await ctx.service.handle(RAW, SIG);

    expect(ctx.seats.countSeatsTaken).toHaveBeenCalledWith(tx, EVENT_ID, NOW, {
      excludeRegistrationId: REGISTRATION_ID,
    });
  });

  it("does not count seats for an event with no limit", async () => {
    const ctx = setup();
    ctx.checkoutRepository.lockEvent.mockResolvedValue({
      ...publishedEvent,
      capacity: null,
    });

    await ctx.service.handle(RAW, SIG);

    expect(ctx.seats.countSeatsTaken).not.toHaveBeenCalled();
  });
});

describe("payment_intent.succeeded: repeats and out-of-order", () => {
  it("does nothing for an event id it already handled (a repeated delivery)", async () => {
    const ctx = setup();
    ctx.webhookEventRepository.recordInTransaction.mockResolvedValue(false);

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("duplicate");

    expect(ctx.checkoutRepository.lockEvent).not.toHaveBeenCalled();
    expect(ctx.checkoutRepository.lockById).not.toHaveBeenCalled();
    expectNoWrites(ctx);
  });

  it("changes nothing when the ticket was already issued (another event for the same payment)", async () => {
    const ctx = setup();
    ctx.checkoutRepository.lockById.mockResolvedValue(
      payment({ status: "succeeded", paidAt: NOW }),
    );
    ctx.checkoutRepository.findRegistrationStatus.mockResolvedValue(
      "registered",
    );

    await ctx.service.handle(RAW, SIG);

    expectNoWrites(ctx);
  });

  it("changes nothing for a refunded payment", async () => {
    const ctx = setup();
    ctx.checkoutRepository.lockById.mockResolvedValue(
      payment({ status: "refunded", paidAt: NOW, refundedAmount: 155_000 }),
    );
    ctx.checkoutRepository.findRegistrationStatus.mockResolvedValue(
      "cancelled",
    );

    await ctx.service.handle(RAW, SIG);

    expectNoWrites(ctx);
  });
});

describe("payment_intent.succeeded: payments that are not ours", () => {
  it("ignores an intent with no payment id (for example `stripe trigger`), touching nothing", async () => {
    const ctx = setup(
      event("payment_intent.succeeded", { metadata: { paymentId: null } }),
    );

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("ignored");
    expect(ctx.checkoutRepository.transaction).not.toHaveBeenCalled();
  });

  it("ignores a payment id that is not a uuid, so it never reaches Postgres", async () => {
    const ctx = setup(
      event("payment_intent.succeeded", {
        metadata: { paymentId: "not-a-uuid" },
      }),
    );

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("ignored");
    expect(ctx.checkoutRepository.findForWebhook).not.toHaveBeenCalled();
  });

  it("ignores a payment id we have no row for, logging it", async () => {
    const ctx = setup();
    ctx.checkoutRepository.findForWebhook.mockResolvedValue(null);

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("ignored");
    expect(ctx.checkoutRepository.transaction).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
  });

  describe("an intent that is not the payment's own (an old or replaced one got paid)", () => {
    it("never issues a ticket for it, never touches the payment or the registration, and says so", async () => {
      const ctx = setup(event("payment_intent.succeeded", { id: "pi_other" }));

      await ctx.service.handle(RAW, SIG);

      expect(ctx.checkoutRepository.markSucceeded).not.toHaveBeenCalled();
      expect(
        ctx.checkoutRepository.registerAfterPayment,
      ).not.toHaveBeenCalled();
      expect(
        ctx.checkoutRepository.cancelPendingRegistration,
      ).not.toHaveBeenCalled();
      expect(console.error).toHaveBeenCalledWith(
        expect.stringContaining("stray intent"),
        expect.objectContaining({ paymentId: PAYMENT_ID }),
      );
    });

    it("gives that intent's money back in full, after the commit, once however often it runs", async () => {
      const ctx = setup(event("payment_intent.succeeded", { id: "pi_other" }));

      await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("refunded");

      expect(ctx.gateway.refundFullPayment).toHaveBeenCalledTimes(1);
      expect(ctx.gateway.refundFullPayment).toHaveBeenCalledWith({
        paymentIntentId: "pi_other",
        paymentId: PAYMENT_ID,
        hasPlatformFee: true,
        // Keyed by the STRAY intent, so it is never mixed up with the payment's own refund.
        idempotencyKey: "refund:pi_other:stray",
      });
      expect(
        ctx.checkoutRepository.transaction.mock.invocationCallOrder[0],
      ).toBeLessThan(ctx.gateway.refundFullPayment.mock.invocationCallOrder[0]);
    });

    it("sends no fee flag when the stray intent carried no platform fee", async () => {
      const ctx = setup(
        event("payment_intent.succeeded", {
          id: "pi_other",
          applicationFeeAmount: null,
        }),
      );

      await ctx.service.handle(RAW, SIG);

      expect(ctx.gateway.refundFullPayment).toHaveBeenCalledWith(
        expect.objectContaining({ hasPlatformFee: false }),
      );
    });

    it("only reports a stray intent that collected nothing", async () => {
      const ctx = setup(
        event("payment_intent.succeeded", {
          id: "pi_other",
          amountReceived: 0,
        }),
      );

      await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("processed");

      expectNoWrites(ctx);
    });

    it("on a failed refund takes the event out of the log, so Stripe's retry repeats the refund", async () => {
      const ctx = setup(event("payment_intent.succeeded", { id: "pi_other" }));
      ctx.gateway.refundFullPayment.mockRejectedValue(
        new Error("network down"),
      );

      await expect(ctx.service.handle(RAW, SIG)).rejects.toThrow(
        "network down",
      );

      expect(ctx.webhookEventRepository.forget).toHaveBeenCalledWith("evt_1");
    });
  });
});

describe("payment_intent.succeeded: a duplicate payment (the ticket is already there)", () => {
  /** The registration already holds its ticket, paid by ANOTHER payment. */
  function alreadyTicketed(paymentOverrides: Partial<Payment> = {}) {
    const ctx = setup();
    ctx.checkoutRepository.lockById.mockResolvedValue(
      payment(paymentOverrides),
    );
    ctx.checkoutRepository.findRegistrationStatus.mockResolvedValue(
      "registered",
    );
    return ctx;
  }

  it("owes the whole payment back as a duplicate payment, and answers 'refunded'", async () => {
    const ctx = alreadyTicketed();

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("refunded");

    // A full refund (price AND fee) is chosen by the reason; the refund row carries it to Stripe.
    expect(ctx.refunds.queueFullRefund).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ id: PAYMENT_ID, totalAmount: 155_000 }),
      "duplicate_payment",
    );
    expect(ctx.refunds.sendRefunds).toHaveBeenCalledWith(["rf_1"]);
    expect(ctx.gateway.refundFullPayment).not.toHaveBeenCalled();
  });

  it("records that the money arrived on THIS payment, and leaves the registration exactly as it is", async () => {
    const ctx = alreadyTicketed();

    await ctx.service.handle(RAW, SIG);

    expect(ctx.checkoutRepository.markSucceeded).toHaveBeenCalledWith(
      tx,
      PAYMENT_ID,
      NOW,
      ["pending", "cancelled"],
    );
    // The ticket belongs to the other payment: it is neither re-issued nor cancelled.
    expect(ctx.checkoutRepository.registerAfterPayment).not.toHaveBeenCalled();
    expect(
      ctx.checkoutRepository.cancelPendingRegistration,
    ).not.toHaveBeenCalled();
  });

  it("treats a payment the sweep had cancelled the same way (an old tab paid it later)", async () => {
    const ctx = alreadyTicketed({ status: "cancelled" });

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("refunded");

    expect(ctx.checkoutRepository.markSucceeded).toHaveBeenCalledWith(
      tx,
      PAYMENT_ID,
      NOW,
      ["pending", "cancelled"],
    );
    expect(ctx.checkoutRepository.registerAfterPayment).not.toHaveBeenCalled();
  });

  it("sends the refund only AFTER the transaction that owes it committed", async () => {
    const ctx = alreadyTicketed();

    await ctx.service.handle(RAW, SIG);

    expect(
      ctx.refunds.queueFullRefund.mock.invocationCallOrder[0],
    ).toBeLessThan(ctx.refunds.sendRefunds.mock.invocationCallOrder[0]);
    expect(
      ctx.checkoutRepository.transaction.mock.invocationCallOrder[0],
    ).toBeLessThan(ctx.refunds.sendRefunds.mock.invocationCallOrder[0]);
  });

  it("logs the duplicate with ids only", async () => {
    const ctx = alreadyTicketed();

    await ctx.service.handle(RAW, SIG);

    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("duplicate payment"),
      expect.objectContaining({ paymentId: PAYMENT_ID, eventId: "evt_1" }),
    );
  });

  it("does not look for an earlier payment while a normal payment is being confirmed", async () => {
    const ctx = setup();

    await ctx.service.handle(RAW, SIG);

    expect(
      ctx.checkoutRepository.hasEarlierSucceededPayment,
    ).not.toHaveBeenCalled();
  });

  it("on the retry of a duplicate with no refund owed yet, owes it again without marking the payment twice", async () => {
    const ctx = alreadyTicketed({ status: "succeeded", paidAt: NOW });
    ctx.checkoutRepository.hasEarlierSucceededPayment.mockResolvedValue(true);

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("refunded");

    expect(
      ctx.checkoutRepository.hasEarlierSucceededPayment,
    ).toHaveBeenCalledWith(
      tx,
      REGISTRATION_ID,
      expect.objectContaining({ id: PAYMENT_ID }),
    );
    expect(ctx.checkoutRepository.markSucceeded).not.toHaveBeenCalled();
    expect(ctx.refunds.queueFullRefund).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ id: PAYMENT_ID }),
      "duplicate_payment",
    );
  });

  it("does not owe a duplicate a second time while its refund is already pending", async () => {
    const ctx = alreadyTicketed({ status: "succeeded", paidAt: NOW });
    ctx.checkoutRepository.hasEarlierSucceededPayment.mockResolvedValue(true);
    ctx.refundRepository.hasLiveRefund.mockResolvedValue(true);

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("processed");

    expect(ctx.refunds.queueFullRefund).not.toHaveBeenCalled();
    expect(ctx.refunds.sendRefunds).not.toHaveBeenCalled();
  });

  it("leaves the REAL payment alone: it came first, so a repeated delivery changes nothing", async () => {
    const ctx = alreadyTicketed({ status: "succeeded", paidAt: NOW });
    ctx.checkoutRepository.hasEarlierSucceededPayment.mockResolvedValue(false);

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("processed");

    expectNoWrites(ctx);
  });

  it("does not refund a duplicate again once money has gone back", async () => {
    const ctx = alreadyTicketed({
      status: "succeeded",
      paidAt: NOW,
      refundedAmount: 155_000,
    });
    ctx.checkoutRepository.hasEarlierSucceededPayment.mockResolvedValue(true);

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("processed");

    expectNoWrites(ctx);
  });

  it("keeps the event in the log and does not fail when Stripe cannot be reached: the owed refund row carries the retry", async () => {
    const ctx = alreadyTicketed();
    ctx.refunds.sendRefunds.mockResolvedValue({
      found: 1,
      requested: 0,
      confirmed: 0,
      failed: 0,
      waiting: 0,
      errors: 1,
    });

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("refunded");

    expect(ctx.refunds.queueFullRefund).toHaveBeenCalledTimes(1);
    expect(ctx.webhookEventRepository.forget).not.toHaveBeenCalled();
  });

  it("still checks the amount first: a wrong amount is never refunded by itself", async () => {
    const ctx = alreadyTicketed();
    ctx.gateway.verifyPaymentEvent.mockReturnValue(
      event("payment_intent.succeeded", { amountReceived: 100 }),
    );

    await ctx.service.handle(RAW, SIG);

    expectNoWrites(ctx);
  });
});

describe("handle: what is logged for each delivery", () => {
  it("logs the type, the event id and the outcome, and nothing personal", async () => {
    const ctx = setup();

    await ctx.service.handle(RAW, SIG);

    expect(console.info).toHaveBeenCalledWith("[payments] webhook delivery", {
      type: "payment_intent.succeeded",
      eventId: "evt_1",
      outcome: "processed",
    });
  });

  it("logs a delivery that was ignored, so it is not invisible", async () => {
    const ctx = setup(
      event("payment_intent.succeeded", { metadata: { paymentId: null } }),
    );

    await ctx.service.handle(RAW, SIG);

    expect(console.info).toHaveBeenCalledWith(
      "[payments] webhook delivery",
      expect.objectContaining({ outcome: "ignored" }),
    );
  });

  it("logs an event type it does not use as ignored", async () => {
    const ctx = setup(event("payment_intent.canceled"));

    await ctx.service.handle(RAW, SIG);

    expect(console.info).toHaveBeenCalledWith(
      "[payments] webhook delivery",
      expect.objectContaining({
        type: "payment_intent.canceled",
        outcome: "ignored",
      }),
    );
  });

  it("warns when a delivery fails verification, without saying why or logging the body", async () => {
    const ctx = setup();
    ctx.gateway.verifyPaymentEvent.mockImplementation(() => {
      throw new Error("bad signature");
    });

    await expect(ctx.service.handle(RAW, SIG)).rejects.toMatchObject({
      status: 400,
    });

    expect(console.warn).toHaveBeenCalledWith(
      expect.stringContaining("failed verification"),
    );
    expect(JSON.stringify(jest.mocked(console.warn).mock.calls)).not.toContain(
      RAW,
    );
    expect(console.info).not.toHaveBeenCalled();
  });
});

describe("payment_intent.succeeded: the amount must match", () => {
  it.each([
    ["less money than asked", { amountReceived: 150_000 }],
    ["another currency", { currency: "usd" }],
    ["no platform fee taken", { applicationFeeAmount: null }],
  ])(
    "issues no ticket and gives no refund for %s, and logs the numbers",
    async (_n, bad) => {
      const ctx = setup(event("payment_intent.succeeded", bad));

      await ctx.service.handle(RAW, SIG);

      expectNoWrites(ctx);
      expect(console.error).toHaveBeenCalledWith(
        expect.stringContaining("amount does not match"),
        expect.objectContaining({ paymentId: PAYMENT_ID, expected: 155_000 }),
      );
    },
  );

  it("logs no personal data: only ids and numbers", async () => {
    const ctx = setup(event("payment_intent.succeeded", { amountReceived: 1 }));

    await ctx.service.handle(RAW, SIG);

    const logged = JSON.stringify((console.error as jest.Mock).mock.calls);
    expect(logged).not.toMatch(/user-1|cus_1|acct_1|whsec_|secret/);
  });
});

describe("payment_intent.succeeded: a late payment (the hold ended)", () => {
  const ended = () =>
    payment({ expiresAt: new Date(NOW.getTime() - 5 * MINUTE) });

  it("takes the seat back when it is still free", async () => {
    const ctx = setup();
    ctx.checkoutRepository.lockById.mockResolvedValue(ended());
    ctx.seats.countSeatsTaken.mockResolvedValue(10);

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("processed");

    expect(ctx.checkoutRepository.registerAfterPayment).toHaveBeenCalled();
    expect(ctx.gateway.refundFullPayment).not.toHaveBeenCalled();
  });

  it("takes the seat back for a payment the sweep had already cancelled", async () => {
    const ctx = setup();
    ctx.checkoutRepository.lockById.mockResolvedValue(
      payment({ status: "cancelled" }),
    );
    ctx.checkoutRepository.findRegistrationStatus.mockResolvedValue(
      "cancelled",
    );

    await ctx.service.handle(RAW, SIG);

    expect(ctx.checkoutRepository.markSucceeded).toHaveBeenCalledWith(
      tx,
      PAYMENT_ID,
      NOW,
      ["pending", "cancelled"],
    );
    expect(ctx.checkoutRepository.registerAfterPayment).toHaveBeenCalled();
  });

  describe("when someone else took the seat", () => {
    function full() {
      const ctx = setup();
      ctx.checkoutRepository.lockById.mockResolvedValue(ended());
      ctx.checkoutRepository.lockEvent.mockResolvedValue({
        ...publishedEvent,
        capacity: 5,
      });
      ctx.seats.countSeatsTaken.mockResolvedValue(5);
      return ctx;
    }

    it("owes the whole payment back, fee included, and never gives a ticket", async () => {
      const ctx = full();

      await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("refunded");

      expect(
        ctx.checkoutRepository.registerAfterPayment,
      ).not.toHaveBeenCalled();
      expect(ctx.refunds.queueFullRefund).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ id: PAYMENT_ID, totalAmount: 155_000 }),
        "seat_unavailable",
      );
      expect(ctx.refunds.sendRefunds).toHaveBeenCalledWith(["rf_1"]);
    });

    it("records that the money arrived and ends the held registration, in the transaction", async () => {
      const ctx = full();

      await ctx.service.handle(RAW, SIG);

      expect(ctx.checkoutRepository.markSucceeded).toHaveBeenCalledWith(
        tx,
        PAYMENT_ID,
        NOW,
        ["pending", "cancelled"],
      );
      expect(
        ctx.checkoutRepository.cancelPendingRegistration,
      ).toHaveBeenCalledWith(tx, REGISTRATION_ID, NOW);
    });

    it("owes the refund INSIDE the transaction and sends it only AFTER it committed", async () => {
      const ctx = full();

      await ctx.service.handle(RAW, SIG);

      // The debt is written in the transaction, next to the payment and the seat...
      expect(
        ctx.checkoutRepository.cancelPendingRegistration.mock
          .invocationCallOrder[0],
      ).toBeLessThan(ctx.refunds.queueFullRefund.mock.invocationCallOrder[0]);
      // ...and Stripe is asked only once that transaction is over.
      expect(
        ctx.checkoutRepository.transaction.mock.invocationCallOrder[0],
      ).toBeLessThan(ctx.refunds.sendRefunds.mock.invocationCallOrder[0]);
      expect(
        ctx.checkoutRepository.transaction.mock.results[0].value,
      ).toBeInstanceOf(Promise);
    });

    it("owes the whole total of a payment that had no platform fee", async () => {
      const ctx = full();
      const noFee = payment({
        expiresAt: new Date(NOW.getTime() - MINUTE),
        platformFeeAmount: 0,
        totalAmount: 150_000,
      });
      ctx.checkoutRepository.lockById.mockResolvedValue(noFee);
      ctx.gateway.verifyPaymentEvent.mockReturnValue(
        event("payment_intent.succeeded", {
          amountReceived: 150_000,
          applicationFeeAmount: null,
        }),
      );

      await ctx.service.handle(RAW, SIG);

      expect(ctx.refunds.queueFullRefund).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ totalAmount: 150_000 }),
        "seat_unavailable",
      );
    });
  });
});

describe("payment_intent.succeeded: the event itself", () => {
  it.each([
    ["cancelled", { status: "cancelled" as const }],
    ["over", { endAt: new Date(NOW.getTime() - 1) }],
    ["not published", { status: "draft" as const }],
  ])(
    "refunds and issues no ticket when the event is %s",
    async (_n, change) => {
      const ctx = setup();
      ctx.checkoutRepository.lockEvent.mockResolvedValue({
        ...publishedEvent,
        ...change,
      });

      await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("refunded");

      expect(
        ctx.checkoutRepository.registerAfterPayment,
      ).not.toHaveBeenCalled();
      expect(ctx.refunds.queueFullRefund).toHaveBeenCalledWith(
        tx,
        expect.anything(),
        "seat_unavailable",
      );
    },
  );
});

describe("payment_intent.succeeded: when the refund does not work", () => {
  function noSeat() {
    const ctx = setup();
    ctx.checkoutRepository.lockEvent.mockResolvedValue({
      ...publishedEvent,
      status: "cancelled",
    });
    return ctx;
  }

  it("keeps the event in the log and does not fail when Stripe cannot be reached: the owed refund row carries the retry", async () => {
    const ctx = noSeat();
    ctx.refunds.sendRefunds.mockResolvedValue({
      found: 1,
      requested: 0,
      confirmed: 0,
      failed: 0,
      waiting: 0,
      errors: 1,
    });

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("refunded");

    expect(ctx.refunds.queueFullRefund).toHaveBeenCalledTimes(1);
    // Not taken out of the log: the delivery is done, the refund job sends the pending row.
    expect(ctx.webhookEventRepository.forget).not.toHaveBeenCalled();
  });

  it("on a redelivery, owes the refund again only if none is owed: the payment is already marked, nothing is written twice", async () => {
    const ctx = noSeat();
    // An earlier delivery committed: paid, registration cancelled, but no refund row exists.
    ctx.checkoutRepository.lockById.mockResolvedValue(
      payment({ status: "succeeded", paidAt: NOW }),
    );
    ctx.checkoutRepository.findRegistrationStatus.mockResolvedValue(
      "cancelled",
    );

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("refunded");

    expect(ctx.checkoutRepository.markSucceeded).not.toHaveBeenCalled();
    expect(ctx.refunds.queueFullRefund).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ id: PAYMENT_ID }),
      "seat_unavailable",
    );
  });

  it("does not owe a second refund on a redelivery once one is already owed", async () => {
    const ctx = noSeat();
    ctx.checkoutRepository.lockById.mockResolvedValue(
      payment({ status: "succeeded", paidAt: NOW }),
    );
    ctx.checkoutRepository.findRegistrationStatus.mockResolvedValue(
      "cancelled",
    );
    ctx.refundRepository.hasLiveRefund.mockResolvedValue(true);

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("processed");

    expect(ctx.refunds.queueFullRefund).not.toHaveBeenCalled();
    expect(ctx.refunds.sendRefunds).not.toHaveBeenCalled();
  });

  it("does not hide a database failure: the event is not recorded and Stripe retries", async () => {
    const ctx = setup();
    ctx.checkoutRepository.lockById.mockRejectedValue(new Error("db down"));

    await expect(ctx.service.handle(RAW, SIG)).rejects.toThrow("db down");
    expect(ctx.gateway.refundFullPayment).not.toHaveBeenCalled();
  });
});

describe("payment_intent.payment_failed", () => {
  const failed = (lastError: PaymentIntentView["lastError"], over = {}) =>
    event("payment_intent.payment_failed", {
      status: "requires_payment_method",
      amountReceived: 0,
      lastError,
      ...over,
    });

  it("stores a safe sentence for the buyer and keeps the payment pending, so they retry on the same intent", async () => {
    const ctx = setup(
      failed({ code: "card_declined", declineCode: "insufficient_funds" }),
    );

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("processed");

    expect(ctx.checkoutRepository.recordFailure).toHaveBeenCalledWith(
      tx,
      PAYMENT_ID,
      "Your card has insufficient funds. Try another card.",
    );
    expect(ctx.checkoutRepository.markSucceeded).not.toHaveBeenCalled();
    expect(
      ctx.checkoutRepository.cancelPendingRegistration,
    ).not.toHaveBeenCalled();
    expect(ctx.gateway.refundFullPayment).not.toHaveBeenCalled();
  });

  describe("the buyer's notification", () => {
    it("tells the buyer the payment failed, with the same safe sentence the checkout page shows, in the same transaction", async () => {
      const ctx = setup(
        failed({ code: "card_declined", declineCode: "insufficient_funds" }),
      );
      const result = { id: "notification-1", channels: ["in_app", "push"] };
      ctx.notifications.notify.mockResolvedValue(result);

      await ctx.service.handle(RAW, SIG);

      expect(ctx.notifications.notify).toHaveBeenCalledTimes(1);
      expect(ctx.notifications.notify).toHaveBeenCalledWith(
        {
          userId: "user-1",
          type: "payment_failed",
          title: "Your payment didn't go through.",
          body: "Your card has insufficient funds. Try another card.",
          paymentId: PAYMENT_ID,
        },
        tx,
      );
      // After the failure was stored, and queued only after the commit.
      expect(
        ctx.checkoutRepository.recordFailure.mock.invocationCallOrder[0],
      ).toBeLessThan(ctx.notifications.notify.mock.invocationCallOrder[0]);
      expect(ctx.notifications.dispatch).toHaveBeenCalledWith([result]);
      expect(ctx.notifications.notify.mock.invocationCallOrder[0]).toBeLessThan(
        ctx.notifications.dispatch.mock.invocationCallOrder[0],
      );
    });

    it("never puts a hint of fraud in the notification: only the plain declined sentence", async () => {
      const ctx = setup(
        failed({ code: "card_declined", declineCode: "stolen_card" }),
      );

      await ctx.service.handle(RAW, SIG);

      expect(ctx.notifications.notify.mock.calls[0][0].body).toBe(
        "Your card was declined. Try another card.",
      );
    });

    it("tells the buyer once per Stripe event, never twice for a repeated delivery", async () => {
      const ctx = setup(failed({ code: "card_declined", declineCode: null }));
      ctx.webhookEventRepository.recordInTransaction.mockResolvedValue(false);

      await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("duplicate");

      expect(ctx.notifications.notify).not.toHaveBeenCalled();
      expect(ctx.notifications.dispatch).not.toHaveBeenCalled();
    });

    it.each(["succeeded", "cancelled", "refunded"] as const)(
      "tells nobody about a failure that arrives after the payment is %s",
      async (status) => {
        const ctx = setup(failed({ code: "card_declined", declineCode: null }));
        ctx.checkoutRepository.lockById.mockResolvedValue(
          payment({ status, paidAt: NOW }),
        );

        await ctx.service.handle(RAW, SIG);

        expect(ctx.notifications.notify).not.toHaveBeenCalled();
        expect(ctx.notifications.dispatch).not.toHaveBeenCalled();
      },
    );

    it("tells nobody about the failure of an intent that is not the payment's own", async () => {
      const ctx = setup(
        failed(
          { code: "card_declined", declineCode: null },
          { id: "pi_other" },
        ),
      );

      await ctx.service.handle(RAW, SIG);

      expect(ctx.notifications.notify).not.toHaveBeenCalled();
    });

    it("queues nothing, and lets Stripe retry, when the notification cannot be written", async () => {
      const ctx = setup(failed({ code: "card_declined", declineCode: null }));
      ctx.notifications.notify.mockRejectedValue(new Error("database down"));

      await expect(ctx.service.handle(RAW, SIG)).rejects.toThrow(
        "database down",
      );

      expect(ctx.notifications.dispatch).not.toHaveBeenCalled();
    });
  });

  it("records the event id in the same transaction", async () => {
    const ctx = setup(failed({ code: "card_declined", declineCode: null }));

    await ctx.service.handle(RAW, SIG);

    expect(ctx.webhookEventRepository.recordInTransaction).toHaveBeenCalledWith(
      tx,
      "evt_1",
      "payment_intent.payment_failed",
    );
  });

  it("never stores a reason that hints at fraud: only the plain declined sentence", async () => {
    const ctx = setup(
      failed({ code: "card_declined", declineCode: "stolen_card" }),
    );

    await ctx.service.handle(RAW, SIG);

    const stored = ctx.checkoutRepository.recordFailure.mock.calls[0][2];
    expect(stored).toBe("Your card was declined. Try another card.");
  });

  it("does nothing for an event it already handled", async () => {
    const ctx = setup(failed({ code: "card_declined", declineCode: null }));
    ctx.webhookEventRepository.recordInTransaction.mockResolvedValue(false);

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("duplicate");
    expect(ctx.checkoutRepository.recordFailure).not.toHaveBeenCalled();
  });

  it.each(["succeeded", "cancelled", "refunded"] as const)(
    "ignores a failure that arrives after the payment is %s (out of order)",
    async (status) => {
      const ctx = setup(failed({ code: "card_declined", declineCode: null }));
      ctx.checkoutRepository.lockById.mockResolvedValue(
        payment({
          status,
          paidAt: status === "cancelled" ? null : NOW,
          refundedAmount: status === "refunded" ? 155_000 : 0,
        }),
      );

      await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("ignored");
      expect(ctx.checkoutRepository.recordFailure).not.toHaveBeenCalled();
    },
  );

  it("ignores a failure of an intent that is not the one stored on the payment", async () => {
    const ctx = setup(
      failed({ code: "card_declined", declineCode: null }, { id: "pi_other" }),
    );

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("ignored");
    expect(ctx.checkoutRepository.recordFailure).not.toHaveBeenCalled();
  });

  it("ignores an intent with no payment id of ours", async () => {
    const ctx = setup(
      failed(
        { code: "card_declined", declineCode: null },
        { metadata: { paymentId: null } },
      ),
    );

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("ignored");
    expect(ctx.checkoutRepository.transaction).not.toHaveBeenCalled();
  });
});

describe("the money going back: charge.refunded and refund.failed", () => {
  const chargeRefunded = (amountRefunded = 150_000): VerifiedPaymentEvent => ({
    ...event("charge.refunded", null),
    charge: { paymentIntentId: "pi_1", amountRefunded },
  });
  const refundFailed = (): VerifiedPaymentEvent => ({
    ...event("refund.failed", null),
    refund: { id: "re_1", failureReason: "lost_or_stolen_card" },
  });

  it("hands charge.refunded to the refund service, with the event's own id and type", async () => {
    const ctx = setup(chargeRefunded());

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("processed");

    expect(ctx.refunds.applyChargeRefunded).toHaveBeenCalledWith(
      { paymentIntentId: "pi_1", amountRefunded: 150_000 },
      { eventId: "evt_1", eventType: "charge.refunded" },
    );
    expectNoWrites(ctx);
  });

  it("hands refund.failed to the refund service", async () => {
    const ctx = setup(refundFailed());

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("processed");

    expect(ctx.refunds.applyRefundFailed).toHaveBeenCalledWith(
      { id: "re_1", failureReason: "lost_or_stolen_card" },
      { eventId: "evt_1", eventType: "refund.failed" },
    );
  });

  it("passes on what the refund service says, so a repeated delivery is answered duplicate", async () => {
    const ctx = setup(chargeRefunded());
    ctx.refunds.applyChargeRefunded.mockResolvedValue("duplicate");

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("duplicate");
  });

  it("lets a failure of the refund service bubble up, so Stripe delivers the event again", async () => {
    const ctx = setup(chargeRefunded());
    ctx.refunds.applyChargeRefunded.mockRejectedValue(new Error("db down"));

    await expect(ctx.service.handle(RAW, SIG)).rejects.toThrow("db down");
  });

  it("ignores a refund event that carries no charge or refund, calling nothing", async () => {
    const ctx = setup(event("charge.refunded", null));

    await expect(ctx.service.handle(RAW, SIG)).resolves.toBe("ignored");
    expect(ctx.refunds.applyChargeRefunded).not.toHaveBeenCalled();
    expect(ctx.refunds.applyRefundFailed).not.toHaveBeenCalled();
  });

  it("still verifies the signature first: a bad one touches nothing", async () => {
    const ctx = setup(chargeRefunded());
    ctx.gateway.verifyPaymentEvent.mockImplementation(() => {
      throw new Error("bad signature");
    });

    await expect(ctx.service.handle(RAW, SIG)).rejects.toMatchObject({
      status: 400,
    });
    expect(ctx.refunds.applyChargeRefunded).not.toHaveBeenCalled();
  });
});
