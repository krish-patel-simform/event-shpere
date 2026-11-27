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
  const service = createPaymentSettlementService({
    checkoutRepository,
    seats,
    webhookEventRepository,
    gateway,
    now: () => NOW,
  } as unknown as PaymentSettlementDeps);
  return {
    service,
    checkoutRepository,
    seats,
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
