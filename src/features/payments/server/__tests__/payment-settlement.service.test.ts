import type { Payment } from "../../../../db/schemas";
import type { DbTransaction } from "../payment-checkout.repository";
import {
  createPaymentSettlementService,
  type PaymentSettlementDeps,
} from "../payment-settlement.service";
import type { PaymentIntentView } from "../stripe-payment.gateway";

jest.mock("server-only", () => ({}));
// The file builds its real instance on import; the real modules would load the database client and
// Stripe. Tests build their own service with fakes.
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
const USER_ID = "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";

const payment = (overrides: Partial<Payment> = {}): Payment =>
  ({
    id: PAYMENT_ID,
    userId: USER_ID,
    eventRegistrationId: REGISTRATION_ID,
    itemAmount: 150_000,
    platformFeeAmount: 5_000,
    totalAmount: 155_000,
    currency: "INR",
    stripePaymentIntentId: "pi_1",
    status: "pending",
    refundedAmount: 0,
    expiresAt: new Date(NOW.getTime() + 10 * MINUTE),
    paidAt: null,
    ...overrides,
  }) as Payment;

const intent: PaymentIntentView = {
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
};

function setup() {
  const checkoutRepository = {
    transaction: jest.fn((work: (tx: DbTransaction) => Promise<unknown>) =>
      work(tx),
    ),
    findForWebhook: jest
      .fn()
      .mockResolvedValue({ payment: payment(), eventId: EVENT_ID }),
    lockEvent: jest.fn().mockResolvedValue({
      id: EVENT_ID,
      title: "Cloud Native Day",
      status: "published",
      endAt: new Date(NOW.getTime() + 24 * 60 * MINUTE),
      capacity: 100,
    }),
    lockById: jest.fn().mockResolvedValue(payment()),
    findRegistrationStatus: jest.fn().mockResolvedValue("pending_payment"),
    markSucceeded: jest.fn().mockResolvedValue(payment()),
    registerAfterPayment: jest.fn().mockResolvedValue({}),
    cancelPendingRegistration: jest.fn().mockResolvedValue({}),
    hasEarlierSucceededPayment: jest.fn().mockResolvedValue(false),
  };
  const seats = { countSeatsTaken: jest.fn().mockResolvedValue(0) };
  const webhookEventRepository = {
    recordInTransaction: jest.fn().mockResolvedValue(true),
    forget: jest.fn().mockResolvedValue(undefined),
  };
  const gateway = {
    refundFullPayment: jest
      .fn()
      .mockResolvedValue({ id: "re_1", status: "pending" }),
  };
  const refundRepository = {
    hasLiveRefund: jest.fn().mockResolvedValue(false),
  };
  // Owing the money (inside the transaction) and sending it (after the commit).
  const refunds = {
    queueFullRefund: jest.fn().mockResolvedValue([{ id: "rf_1" }]),
    sendRefunds: jest.fn().mockResolvedValue(undefined),
  };
  // The buyer's notification (notifications feature), written with the ticket.
  const notifications = {
    notify: jest
      .fn()
      .mockResolvedValue({ id: "notification-1", channels: ["in_app"] }),
    dispatch: jest.fn().mockResolvedValue(undefined),
  };
  const service = createPaymentSettlementService({
    checkoutRepository,
    seats,
    refundRepository,
    refunds,
    webhookEventRepository,
    gateway,
    notifications,
    now: () => NOW,
  } as unknown as PaymentSettlementDeps);
  return {
    service,
    checkoutRepository,
    seats,
    refundRepository,
    refunds,
    webhookEventRepository,
    gateway,
    notifications,
  };
}

const sync = { kind: "sync" } as const;
const webhook = {
  kind: "webhook",
  eventId: "evt_1",
  eventType: "payment_intent.succeeded",
} as const;

beforeEach(() => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  jest.spyOn(console, "info").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("settleSucceeded from a sync (our own question to Stripe)", () => {
  it("issues the ticket exactly as a webhook would, without recording any event id", async () => {
    const { service, checkoutRepository, webhookEventRepository } = setup();

    await expect(
      service.settleSucceeded({ intent, paymentId: PAYMENT_ID, source: sync }),
    ).resolves.toBe("processed");

    expect(checkoutRepository.markSucceeded).toHaveBeenCalledWith(
      tx,
      PAYMENT_ID,
      NOW,
      ["pending", "cancelled"],
    );
    expect(checkoutRepository.registerAfterPayment).toHaveBeenCalledWith(
      tx,
      REGISTRATION_ID,
      NOW,
    );
    expect(webhookEventRepository.recordInTransaction).not.toHaveBeenCalled();
  });

  it("records the event id for a webhook, in the same transaction", async () => {
    const { service, webhookEventRepository, checkoutRepository } = setup();

    await service.settleSucceeded({
      intent,
      paymentId: PAYMENT_ID,
      source: webhook,
    });

    expect(webhookEventRepository.recordInTransaction).toHaveBeenCalledWith(
      tx,
      "evt_1",
      "payment_intent.succeeded",
    );
    expect(
      webhookEventRepository.recordInTransaction.mock.invocationCallOrder[0],
    ).toBeLessThan(
      checkoutRepository.markSucceeded.mock.invocationCallOrder[0],
    );
  });

  it("is safe to ask twice: the second time the ticket is already there and nothing is written", async () => {
    const { service, checkoutRepository, gateway } = setup();
    checkoutRepository.lockById.mockResolvedValue(
      payment({ status: "succeeded", paidAt: NOW }),
    );
    checkoutRepository.findRegistrationStatus.mockResolvedValue("registered");

    await expect(
      service.settleSucceeded({ intent, paymentId: PAYMENT_ID, source: sync }),
    ).resolves.toBe("processed");

    expect(checkoutRepository.markSucceeded).not.toHaveBeenCalled();
    expect(checkoutRepository.registerAfterPayment).not.toHaveBeenCalled();
    expect(gateway.refundFullPayment).not.toHaveBeenCalled();
  });

  describe("the buyer's notification", () => {
    it("tells the buyer their ticket is confirmed, in the same transaction as the ticket", async () => {
      const { service, checkoutRepository, notifications } = setup();

      await service.settleSucceeded({
        intent,
        paymentId: PAYMENT_ID,
        source: webhook,
      });

      expect(notifications.notify).toHaveBeenCalledTimes(1);
      expect(notifications.notify).toHaveBeenCalledWith(
        {
          userId: USER_ID,
          type: "registration_confirmed",
          title: "You're registered for Cloud Native Day.",
          body: "Your payment went through and your ticket is ready in My tickets.",
          eventId: EVENT_ID,
          registrationId: REGISTRATION_ID,
          paymentId: PAYMENT_ID,
        },
        tx,
      );
      // After the ticket was written, so it never says "registered" about a ticket that failed.
      expect(
        checkoutRepository.registerAfterPayment.mock.invocationCallOrder[0],
      ).toBeLessThan(notifications.notify.mock.invocationCallOrder[0]);
    });

    it("queues the notification's jobs only AFTER the transaction committed", async () => {
      const { service, checkoutRepository, notifications } = setup();
      const result = { id: "notification-1", channels: ["in_app", "push"] };
      notifications.notify.mockResolvedValue(result);

      await service.settleSucceeded({
        intent,
        paymentId: PAYMENT_ID,
        source: webhook,
      });

      expect(notifications.dispatch).toHaveBeenCalledTimes(1);
      expect(notifications.dispatch).toHaveBeenCalledWith([result]);
      // The transaction callback has returned (the commit) before the jobs are added.
      await checkoutRepository.transaction.mock.results[0].value;
      expect(notifications.notify.mock.invocationCallOrder[0]).toBeLessThan(
        notifications.dispatch.mock.invocationCallOrder[0],
      );
    });

    it("queues nothing when the transaction fails: the ticket and the notification were rolled back", async () => {
      const { service, checkoutRepository, notifications } = setup();
      checkoutRepository.registerAfterPayment.mockRejectedValue(
        new Error("database down"),
      );

      await expect(
        service.settleSucceeded({
          intent,
          paymentId: PAYMENT_ID,
          source: webhook,
        }),
      ).rejects.toThrow("database down");

      expect(notifications.dispatch).not.toHaveBeenCalled();
    });

    it("queues nothing for a repeat that finds the ticket already there", async () => {
      const { service, checkoutRepository, notifications } = setup();
      checkoutRepository.lockById.mockResolvedValue(
        payment({ status: "succeeded", paidAt: NOW }),
      );
      checkoutRepository.findRegistrationStatus.mockResolvedValue("registered");

      await service.settleSucceeded({
        intent,
        paymentId: PAYMENT_ID,
        source: webhook,
      });

      expect(notifications.dispatch).not.toHaveBeenCalled();
    });

    it("does the same when our own sync (not the webhook) finds the payment", async () => {
      const { service, notifications } = setup();

      await service.settleSucceeded({
        intent,
        paymentId: PAYMENT_ID,
        source: sync,
      });

      expect(notifications.notify).toHaveBeenCalledTimes(1);
    });

    it("does not notify again when a delivery finds the ticket already there", async () => {
      const { service, checkoutRepository, notifications } = setup();
      checkoutRepository.lockById.mockResolvedValue(
        payment({ status: "succeeded", paidAt: NOW }),
      );
      checkoutRepository.findRegistrationStatus.mockResolvedValue("registered");

      await service.settleSucceeded({
        intent,
        paymentId: PAYMENT_ID,
        source: webhook,
      });

      expect(notifications.notify).not.toHaveBeenCalled();
    });

    it("does not tell a delivery Stripe already sent (the event id was seen)", async () => {
      const { service, webhookEventRepository, notifications } = setup();
      webhookEventRepository.recordInTransaction.mockResolvedValue(false);

      await expect(
        service.settleSucceeded({
          intent,
          paymentId: PAYMENT_ID,
          source: webhook,
        }),
      ).resolves.toBe("duplicate");

      expect(notifications.notify).not.toHaveBeenCalled();
    });

    it("does not say 'registered' when the money goes back because the seat is gone", async () => {
      const { service, checkoutRepository, seats, notifications } = setup();
      checkoutRepository.lockById.mockResolvedValue(
        payment({ expiresAt: new Date(NOW.getTime() - MINUTE) }),
      );
      seats.countSeatsTaken.mockResolvedValue(100);

      await service.settleSucceeded({
        intent,
        paymentId: PAYMENT_ID,
        source: sync,
      });

      expect(notifications.notify).not.toHaveBeenCalled();
    });

    it("does not say 'registered' for a duplicate payment (the ticket was already there)", async () => {
      const { service, checkoutRepository, notifications } = setup();
      checkoutRepository.findRegistrationStatus.mockResolvedValue("registered");

      await service.settleSucceeded({
        intent,
        paymentId: PAYMENT_ID,
        source: sync,
      });

      expect(notifications.notify).not.toHaveBeenCalled();
    });

    it("does not say 'registered' for an amount that does not match", async () => {
      const { service, notifications } = setup();

      await service.settleSucceeded({
        intent: { ...intent, amountReceived: 1 },
        paymentId: PAYMENT_ID,
        source: sync,
      });

      expect(notifications.notify).not.toHaveBeenCalled();
    });

    it("rolls the ticket back with it when the notification cannot be written", async () => {
      const { service, notifications } = setup();
      notifications.notify.mockRejectedValue(new Error("database down"));

      await expect(
        service.settleSucceeded({
          intent,
          paymentId: PAYMENT_ID,
          source: webhook,
        }),
      ).rejects.toThrow("database down");
    });
  });

  it("ignores a payment it has no row for", async () => {
    const { service, checkoutRepository } = setup();
    checkoutRepository.findForWebhook.mockResolvedValue(null);

    await expect(
      service.settleSucceeded({ intent, paymentId: PAYMENT_ID, source: sync }),
    ).resolves.toBe("ignored");

    expect(checkoutRepository.transaction).not.toHaveBeenCalled();
  });

  it("owes the whole payment back, in the same transaction, when the seat is gone", async () => {
    const { service, checkoutRepository, seats, refunds, gateway } = setup();
    const expired = payment({ expiresAt: new Date(NOW.getTime() - MINUTE) });
    checkoutRepository.lockById.mockResolvedValue(expired);
    seats.countSeatsTaken.mockResolvedValue(100);

    await expect(
      service.settleSucceeded({ intent, paymentId: PAYMENT_ID, source: sync }),
    ).resolves.toBe("refunded");

    // The debt is written inside the transaction (the same tx as the payment and the seat)...
    expect(refunds.queueFullRefund).toHaveBeenCalledWith(
      tx,
      expired,
      "seat_unavailable",
    );
    expect(
      checkoutRepository.cancelPendingRegistration.mock.invocationCallOrder[0],
    ).toBeLessThan(refunds.queueFullRefund.mock.invocationCallOrder[0]);
    // ...and Stripe is asked afterwards, through the refund row, not directly.
    expect(refunds.sendRefunds).toHaveBeenCalledWith(["rf_1"]);
    expect(refunds.sendRefunds.mock.invocationCallOrder[0]).toBeGreaterThan(
      refunds.queueFullRefund.mock.invocationCallOrder[0],
    );
    expect(gateway.refundFullPayment).not.toHaveBeenCalled();
  });

  it("does not refund again when a late webhook finds a payment the buyer already cancelled (a refund is pending)", async () => {
    // Sync made the payment succeeded, the buyer cancelled (a pending refunds row, refundedAmount
    // still 0), then Stripe's original webhook arrives with a new event id.
    const { service, checkoutRepository, refundRepository, gateway } = setup();
    checkoutRepository.lockById.mockResolvedValue(
      payment({ status: "succeeded", refundedAmount: 0 }),
    );
    checkoutRepository.findRegistrationStatus.mockResolvedValue("cancelled");
    refundRepository.hasLiveRefund.mockResolvedValue(true);

    await expect(
      service.settleSucceeded({
        intent,
        paymentId: PAYMENT_ID,
        source: webhook,
      }),
    ).resolves.toBe("processed");

    expect(refundRepository.hasLiveRefund).toHaveBeenCalledWith(tx, PAYMENT_ID);
    expect(gateway.refundFullPayment).not.toHaveBeenCalled();
  });

  it("still owes the refund of a paid payment with no ticket when no refund was ever queued", async () => {
    const { service, checkoutRepository, refundRepository, refunds } = setup();
    checkoutRepository.lockById.mockResolvedValue(
      payment({ status: "succeeded", refundedAmount: 0 }),
    );
    checkoutRepository.findRegistrationStatus.mockResolvedValue("cancelled");
    refundRepository.hasLiveRefund.mockResolvedValue(false);

    await expect(
      service.settleSucceeded({
        intent,
        paymentId: PAYMENT_ID,
        source: webhook,
      }),
    ).resolves.toBe("refunded");

    expect(refunds.queueFullRefund).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ id: PAYMENT_ID }),
      "seat_unavailable",
    );
    expect(refunds.sendRefunds).toHaveBeenCalledWith(["rf_1"]);
  });

  it("does not look for a refund when the payment is not paid yet", async () => {
    const { service, refundRepository } = setup();

    await service.settleSucceeded({
      intent,
      paymentId: PAYMENT_ID,
      source: sync,
    });

    expect(refundRepository.hasLiveRefund).not.toHaveBeenCalled();
  });

  it("owes a duplicate back as a duplicate payment and leaves the registration alone", async () => {
    const { service, checkoutRepository, refunds, gateway } = setup();
    checkoutRepository.findRegistrationStatus.mockResolvedValue("registered");

    await expect(
      service.settleSucceeded({ intent, paymentId: PAYMENT_ID, source: sync }),
    ).resolves.toBe("refunded");

    expect(refunds.queueFullRefund).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ id: PAYMENT_ID }),
      "duplicate_payment",
    );
    expect(refunds.sendRefunds).toHaveBeenCalledWith(["rf_1"]);
    expect(gateway.refundFullPayment).not.toHaveBeenCalled();
    expect(checkoutRepository.registerAfterPayment).not.toHaveBeenCalled();
    expect(checkoutRepository.cancelPendingRegistration).not.toHaveBeenCalled();
  });

  it("keeps the refund owed and does not fail when Stripe cannot be reached right after the commit", async () => {
    // The old Issue 3: a Stripe outage right after the commit left a paid buyer with no ticket and
    // nothing to retry the refund. Now the debt is a `pending` row committed with the payment, and
    // `sendRefunds` reports the failure instead of throwing, so the refund job sends it later.
    const {
      service,
      checkoutRepository,
      seats,
      refunds,
      webhookEventRepository,
    } = setup();
    checkoutRepository.lockById.mockResolvedValue(
      payment({ expiresAt: new Date(NOW.getTime() - MINUTE) }),
    );
    seats.countSeatsTaken.mockResolvedValue(100);
    refunds.sendRefunds.mockResolvedValue({
      found: 1,
      requested: 0,
      confirmed: 0,
      failed: 0,
      waiting: 0,
      errors: 1,
    });

    await expect(
      service.settleSucceeded({ intent, paymentId: PAYMENT_ID, source: sync }),
    ).resolves.toBe("refunded");

    expect(refunds.queueFullRefund).toHaveBeenCalledTimes(1);
    // Nothing to take out of the log: the row, not Stripe's retry, carries the refund now.
    expect(webhookEventRepository.forget).not.toHaveBeenCalled();
  });

  it("sends nothing when a refund was already owed (the live-refund index inserted no row)", async () => {
    const { service, checkoutRepository, seats, refunds } = setup();
    checkoutRepository.lockById.mockResolvedValue(
      payment({ expiresAt: new Date(NOW.getTime() - MINUTE) }),
    );
    seats.countSeatsTaken.mockResolvedValue(100);
    refunds.queueFullRefund.mockResolvedValue([]);

    await expect(
      service.settleSucceeded({ intent, paymentId: PAYMENT_ID, source: sync }),
    ).resolves.toBe("refunded");

    expect(refunds.sendRefunds).not.toHaveBeenCalled();
  });

  it("writes nothing for an amount that does not match, whoever asks", async () => {
    const { service, checkoutRepository, gateway } = setup();

    await service.settleSucceeded({
      intent: { ...intent, amountReceived: 100 },
      paymentId: PAYMENT_ID,
      source: sync,
    });

    expect(checkoutRepository.markSucceeded).not.toHaveBeenCalled();
    expect(checkoutRepository.registerAfterPayment).not.toHaveBeenCalled();
    expect(gateway.refundFullPayment).not.toHaveBeenCalled();
  });
});

describe("settleSucceeded for a SESSION SEAT", () => {
  const SEAT_ID = "5e6f7a8b-9c0d-4e1f-8a2b-4c5d6e7f8a9b";
  const SESSION_ID = "4d5e6f7a-8b9c-4d0e-9f1a-3b4c5d6e7f8a";
  const startsIn = (minutes: number) =>
    new Date(NOW.getTime() + minutes * MINUTE);

  /** The seat payment: ₹499 + the ₹50 fee, the same fee a ticket carries. */
  const seatPayment = (overrides: Partial<Payment> = {}) =>
    payment({
      kind: "session_seat",
      eventRegistrationId: null,
      sessionRegistrationId: SEAT_ID,
      itemAmount: 49_900,
      platformFeeAmount: 5_000,
      totalAmount: 54_900,
      ...overrides,
    } as Partial<Payment>);
  const seatIntent: PaymentIntentView = {
    ...intent,
    amount: 54_900,
    amountReceived: 54_900,
  };

  function setupSeat(
    over: {
      payment?: Payment;
      session?: Partial<{
        status: string;
        startAt: Date | null;
        hallCapacity: number | null;
      }>;
      ticketStatus?: string | null;
    } = {},
  ) {
    const ctx = setup();
    const p = over.payment ?? seatPayment();
    const { checkoutRepository } = ctx;
    checkoutRepository.findForWebhook.mockResolvedValue({
      payment: p,
      eventId: EVENT_ID,
    });
    checkoutRepository.lockById.mockResolvedValue(p);
    Object.assign(checkoutRepository, {
      findSessionRegistrationStatus: jest
        .fn()
        .mockResolvedValue("pending_payment"),
      findSessionIdOfRegistration: jest.fn().mockResolvedValue(SESSION_ID),
      findSessionFacts: jest.fn().mockResolvedValue({
        id: SESSION_ID,
        eventId: EVENT_ID,
        status: "scheduled",
        startAt: startsIn(60),
        hallCapacity: 30,
        ...over.session,
      }),
      findUserEventRegistrationStatus: jest
        .fn()
        .mockResolvedValue(
          over.ticketStatus === undefined ? "registered" : over.ticketStatus,
        ),
      registerSessionAfterPayment: jest.fn().mockResolvedValue(true),
      cancelPendingSessionRegistration: jest.fn().mockResolvedValue(true),
    });
    Object.assign(ctx.seats, {
      countSessionSeatsTaken: jest.fn().mockResolvedValue(0),
    });
    return ctx as typeof ctx & {
      checkoutRepository: typeof ctx.checkoutRepository & {
        registerSessionAfterPayment: jest.Mock;
        cancelPendingSessionRegistration: jest.Mock;
        findSessionRegistrationStatus: jest.Mock;
        hasEarlierSucceededPayment: jest.Mock;
      };
      seats: typeof ctx.seats & { countSessionSeatsTaken: jest.Mock };
    };
  }

  const settle = (service: ReturnType<typeof setup>["service"]) =>
    service.settleSucceeded({
      intent: seatIntent,
      paymentId: PAYMENT_ID,
      source: sync,
    });

  it("writes no notification for a session seat: it is not a situation of the matrix", async () => {
    const { service, notifications } = setupSeat();

    await settle(service);

    expect(notifications.notify).not.toHaveBeenCalled();
  });

  it("books the seat after the verified payment: the SESSION registration, not the event one", async () => {
    const { service, checkoutRepository, gateway } = setupSeat();

    await expect(settle(service)).resolves.toBe("processed");

    expect(checkoutRepository.markSucceeded).toHaveBeenCalledWith(
      tx,
      PAYMENT_ID,
      NOW,
      ["pending", "cancelled"],
    );
    expect(checkoutRepository.registerSessionAfterPayment).toHaveBeenCalledWith(
      tx,
      SEAT_ID,
      NOW,
    );
    expect(checkoutRepository.registerAfterPayment).not.toHaveBeenCalled();
    expect(gateway.refundFullPayment).not.toHaveBeenCalled();
  });

  it("takes the money of a seat with the fee: the fee in the intent must match the row", async () => {
    const { service, checkoutRepository } = setupSeat();

    await service.settleSucceeded({
      intent: { ...seatIntent, applicationFeeAmount: 0 },
      paymentId: PAYMENT_ID,
      source: sync,
    });

    expect(
      checkoutRepository.registerSessionAfterPayment,
    ).not.toHaveBeenCalled();
  });

  it("locks the event BEFORE the payment, the order every other code uses", async () => {
    const { service, checkoutRepository } = setupSeat();

    await settle(service);

    expect(checkoutRepository.lockEvent).toHaveBeenCalledWith(tx, EVENT_ID);
    expect(
      checkoutRepository.lockEvent.mock.invocationCallOrder[0],
    ).toBeLessThan(checkoutRepository.lockById.mock.invocationCallOrder[0]);
  });

  it("refunds in full, releasing the seat, when the hold ended and the hall filled up", async () => {
    const { service, checkoutRepository, seats, refunds } = setupSeat({
      payment: seatPayment({ expiresAt: new Date(NOW.getTime() - MINUTE) }),
    });
    seats.countSessionSeatsTaken.mockResolvedValue(30);

    await expect(settle(service)).resolves.toBe("refunded");

    expect(
      checkoutRepository.cancelPendingSessionRegistration,
    ).toHaveBeenCalledWith(tx, SEAT_ID, NOW);
    expect(
      checkoutRepository.registerSessionAfterPayment,
    ).not.toHaveBeenCalled();
    expect(refunds.queueFullRefund).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ id: PAYMENT_ID, totalAmount: 54_900 }),
      "seat_unavailable",
    );
    expect(refunds.sendRefunds).toHaveBeenCalledWith(["rf_1"]);
  });

  it("counts the hall's seats without this seat itself", async () => {
    const { service, seats } = setupSeat();

    await settle(service);

    expect(seats.countSessionSeatsTaken).toHaveBeenCalledWith(
      tx,
      SESSION_ID,
      NOW,
      { excludeRegistrationId: SEAT_ID },
    );
  });

  it("takes the seat back for a late payment when the hall still has room", async () => {
    const { service, checkoutRepository } = setupSeat({
      payment: seatPayment({
        status: "cancelled",
        expiresAt: new Date(NOW.getTime() - MINUTE),
      }),
    });
    checkoutRepository.findSessionRegistrationStatus.mockResolvedValue(
      "cancelled",
    );

    await expect(settle(service)).resolves.toBe("processed");
    expect(checkoutRepository.registerSessionAfterPayment).toHaveBeenCalled();
  });

  it("an online session has no limit: it never asks for the seat count", async () => {
    const { service, seats, checkoutRepository } = setupSeat({
      session: { hallCapacity: null },
      payment: seatPayment({ expiresAt: new Date(NOW.getTime() - MINUTE) }),
    });

    await expect(settle(service)).resolves.toBe("processed");
    expect(seats.countSessionSeatsTaken).not.toHaveBeenCalled();
    expect(checkoutRepository.registerSessionAfterPayment).toHaveBeenCalled();
  });

  it.each([
    ["the session was cancelled", { session: { status: "cancelled" } }],
    ["the session has already started", { session: { startAt: startsIn(-1) } }],
    ["the buyer cancelled their event ticket", { ticketStatus: "cancelled" }],
    ["the buyer has no event ticket any more", { ticketStatus: null }],
  ])(
    "refunds in full and gives no seat when %s, even with a live hold",
    async (_name, over) => {
      const { service, checkoutRepository, refunds } = setupSeat(over);

      await expect(settle(service)).resolves.toBe("refunded");

      expect(
        checkoutRepository.registerSessionAfterPayment,
      ).not.toHaveBeenCalled();
      expect(
        checkoutRepository.cancelPendingSessionRegistration,
      ).toHaveBeenCalled();
      expect(refunds.queueFullRefund).toHaveBeenCalledTimes(1);
      expect(refunds.queueFullRefund).toHaveBeenCalledWith(
        tx,
        expect.anything(),
        "seat_unavailable",
      );
    },
  );

  it("refunds a second payment for a seat that is already booked, and leaves the seat alone", async () => {
    const { service, checkoutRepository, refunds } = setupSeat();
    checkoutRepository.findSessionRegistrationStatus.mockResolvedValue(
      "registered",
    );

    await expect(settle(service)).resolves.toBe("refunded");

    expect(refunds.queueFullRefund).toHaveBeenCalledWith(
      tx,
      expect.anything(),
      "duplicate_payment",
    );
    expect(
      checkoutRepository.registerSessionAfterPayment,
    ).not.toHaveBeenCalled();
    expect(
      checkoutRepository.cancelPendingSessionRegistration,
    ).not.toHaveBeenCalled();
  });

  it("asks about an earlier payment on the SESSION registration for an already paid seat", async () => {
    const { service, checkoutRepository } = setupSeat({
      payment: seatPayment({ status: "succeeded", paidAt: NOW }),
    });
    checkoutRepository.findSessionRegistrationStatus.mockResolvedValue(
      "registered",
    );

    await settle(service);

    expect(checkoutRepository.hasEarlierSucceededPayment).toHaveBeenCalledWith(
      tx,
      SEAT_ID,
      expect.objectContaining({ id: PAYMENT_ID }),
      "session_seat",
    );
  });

  it("ignores a payment whose session registration is gone", async () => {
    const { service, checkoutRepository, gateway } = setupSeat();
    checkoutRepository.findSessionRegistrationStatus.mockResolvedValue(null);

    await expect(settle(service)).resolves.toBe("ignored");
    expect(gateway.refundFullPayment).not.toHaveBeenCalled();
  });
});
