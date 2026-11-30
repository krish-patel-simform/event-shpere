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

const NOW = new Date("2026-11-26T10:00:00.000Z");
const MINUTE = 60 * 1000;
const tx = {} as DbTransaction;

const PAYMENT_ID = "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d";
const REGISTRATION_ID = "3c4d5e6f-7a8b-4c9d-8e0f-2a3b4c5d6e7f";
const EVENT_ID = "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10";

const payment = (overrides: Partial<Payment> = {}): Payment =>
  ({
    id: PAYMENT_ID,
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
  const service = createPaymentSettlementService({
    checkoutRepository,
    seats,
    refundRepository,
    webhookEventRepository,
    gateway,
    now: () => NOW,
  } as unknown as PaymentSettlementDeps);
  return {
    service,
    checkoutRepository,
    seats,
    refundRepository,
    webhookEventRepository,
    gateway,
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

  it("ignores a payment it has no row for", async () => {
    const { service, checkoutRepository } = setup();
    checkoutRepository.findForWebhook.mockResolvedValue(null);

    await expect(
      service.settleSucceeded({ intent, paymentId: PAYMENT_ID, source: sync }),
    ).resolves.toBe("ignored");

    expect(checkoutRepository.transaction).not.toHaveBeenCalled();
  });

  it("gives the money back when the seat is gone, with the same key a webhook would use", async () => {
    const { service, checkoutRepository, seats, gateway } = setup();
    checkoutRepository.lockById.mockResolvedValue(
      payment({ expiresAt: new Date(NOW.getTime() - MINUTE) }),
    );
    seats.countSeatsTaken.mockResolvedValue(100);

    await expect(
      service.settleSucceeded({ intent, paymentId: PAYMENT_ID, source: sync }),
    ).resolves.toBe("refunded");

    expect(gateway.refundFullPayment).toHaveBeenCalledWith({
      paymentIntentId: "pi_1",
      paymentId: PAYMENT_ID,
      hasPlatformFee: true,
      idempotencyKey: `refund:${PAYMENT_ID}:no-seat`,
    });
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

  it("still repeats the refund of a paid payment with no ticket when no refund was ever queued", async () => {
    const { service, checkoutRepository, refundRepository, gateway } = setup();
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

    expect(gateway.refundFullPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: `refund:${PAYMENT_ID}:no-seat`,
      }),
    );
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

  it("gives a duplicate back with the duplicate key and leaves the registration alone", async () => {
    const { service, checkoutRepository, gateway } = setup();
    checkoutRepository.findRegistrationStatus.mockResolvedValue("registered");

    await expect(
      service.settleSucceeded({ intent, paymentId: PAYMENT_ID, source: sync }),
    ).resolves.toBe("refunded");

    expect(gateway.refundFullPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: `refund:${PAYMENT_ID}:duplicate`,
      }),
    );
    expect(checkoutRepository.registerAfterPayment).not.toHaveBeenCalled();
    expect(checkoutRepository.cancelPendingRegistration).not.toHaveBeenCalled();
  });

  it("throws a failed refund, with no event id to take out of a log", async () => {
    const {
      service,
      checkoutRepository,
      seats,
      gateway,
      webhookEventRepository,
    } = setup();
    checkoutRepository.lockById.mockResolvedValue(
      payment({ expiresAt: new Date(NOW.getTime() - MINUTE) }),
    );
    seats.countSeatsTaken.mockResolvedValue(100);
    gateway.refundFullPayment.mockRejectedValue(new Error("network down"));

    await expect(
      service.settleSucceeded({ intent, paymentId: PAYMENT_ID, source: sync }),
    ).rejects.toThrow("network down");

    expect(webhookEventRepository.forget).not.toHaveBeenCalled();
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
      userId: "user-1",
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
    const { service, checkoutRepository, seats, gateway } = setupSeat({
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
    expect(gateway.refundFullPayment).toHaveBeenCalledWith({
      paymentIntentId: "pi_1",
      paymentId: PAYMENT_ID,
      hasPlatformFee: true,
      idempotencyKey: `refund:${PAYMENT_ID}:no-seat`,
    });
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
      const { service, checkoutRepository, gateway } = setupSeat(over);

      await expect(settle(service)).resolves.toBe("refunded");

      expect(
        checkoutRepository.registerSessionAfterPayment,
      ).not.toHaveBeenCalled();
      expect(
        checkoutRepository.cancelPendingSessionRegistration,
      ).toHaveBeenCalled();
      expect(gateway.refundFullPayment).toHaveBeenCalledTimes(1);
    },
  );

  it("refunds a second payment for a seat that is already booked, and leaves the seat alone", async () => {
    const { service, checkoutRepository, gateway } = setupSeat();
    checkoutRepository.findSessionRegistrationStatus.mockResolvedValue(
      "registered",
    );

    await expect(settle(service)).resolves.toBe("refunded");

    expect(gateway.refundFullPayment).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: `refund:${PAYMENT_ID}:duplicate`,
      }),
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
