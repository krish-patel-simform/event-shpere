import type { Payment } from "../../../../db/schemas";
import {
  createPaymentHoldService,
  HOLD_MINUTES,
  MAX_OPEN_HOLDS,
  type HoldSeatInput,
} from "../payment-hold.service";
import type { DbTransaction } from "../payment-checkout.repository";

jest.mock("server-only", () => ({}));
// The service file builds its real instance on import; the real repositories would load the
// database client and the env settings. Tests build their own service with fakes.
jest.mock("../payment-checkout.repository", () => ({}));
jest.mock("../payment.repository", () => ({}));
jest.mock("../payout-account.repository", () => ({}));

const NOW = new Date("2026-11-26T10:00:00.000Z");
const MINUTE = 60 * 1000;
const tx = {} as DbTransaction;

const input: HoldSeatInput = {
  userId: "user-1",
  organizerId: "org-1",
  eventRegistrationId: "reg-1",
  itemAmount: 150_000,
  currency: "USD",
  at: NOW,
};

const fee = { id: "fee-1", feeAmount: 5_000 };

const openAccount = {
  transfersEnabled: true,
  disconnectedAt: null,
  closedAt: null,
};

/** A pending payment of the registration, with a hold that ends at `expiresAt`. */
const payment = (overrides: Partial<Payment> = {}): Payment =>
  ({
    id: "pay-1",
    userId: "user-1",
    organizerId: "org-1",
    kind: "event_ticket",
    eventRegistrationId: "reg-1",
    sessionRegistrationId: null,
    itemAmount: 150_000,
    platformFeeSettingId: "fee-1",
    platformFeeAmount: 5_000,
    totalAmount: 155_000,
    currency: "USD",
    stripePaymentIntentId: null,
    status: "pending",
    failureReason: null,
    refundedAmount: 0,
    expiresAt: new Date(NOW.getTime() + HOLD_MINUTES * MINUTE),
    paidAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }) as Payment;

function setup() {
  const checkoutRepository = {
    findPendingForEventRegistration: jest.fn().mockResolvedValue(null),
    findPendingForSessionRegistration: jest.fn().mockResolvedValue(null),
    lockUserHolds: jest.fn().mockResolvedValue(undefined),
    countOpenHolds: jest.fn().mockResolvedValue(0),
    insertHold: jest
      .fn()
      .mockImplementation(async (_tx, hold) =>
        payment({ ...hold, id: "pay-new" }),
      ),
    extendHold: jest.fn(),
    markCancelled: jest.fn().mockResolvedValue(null),
  };
  const paymentRepository = {
    findFeeInForce: jest.fn().mockResolvedValue(fee),
  };
  const payoutAccountRepository = {
    findByOrganizerId: jest.fn().mockResolvedValue(openAccount),
  };
  const service = createPaymentHoldService({
    checkoutRepository,
    paymentRepository,
    payoutAccountRepository,
  } as unknown as Parameters<typeof createPaymentHoldService>[0]);
  return {
    service,
    checkoutRepository,
    paymentRepository,
    payoutAccountRepository,
  };
}

describe("holdSeat: a new hold", () => {
  it("copies the price and the fee in force and holds the seat for 15 minutes", async () => {
    const { service, checkoutRepository, paymentRepository } = setup();

    await service.holdSeat(tx, input);

    expect(paymentRepository.findFeeInForce).toHaveBeenCalledWith("USD", NOW);
    expect(checkoutRepository.insertHold).toHaveBeenCalledWith(tx, {
      kind: "event_ticket",
      userId: "user-1",
      organizerId: "org-1",
      eventRegistrationId: "reg-1",
      itemAmount: 150_000,
      platformFeeSettingId: "fee-1",
      platformFeeAmount: 5_000,
      currency: "USD",
      expiresAt: new Date(NOW.getTime() + 15 * MINUTE),
    });
  });

  it("hands back the live hold the buyer already has, changing and checking nothing", async () => {
    const { service, checkoutRepository, paymentRepository } = setup();
    const live = payment();
    checkoutRepository.findPendingForEventRegistration.mockResolvedValue(live);

    await expect(service.holdSeat(tx, input)).resolves.toBe(live);

    expect(checkoutRepository.insertHold).not.toHaveBeenCalled();
    expect(checkoutRepository.extendHold).not.toHaveBeenCalled();
    expect(paymentRepository.findFeeInForce).not.toHaveBeenCalled();
  });
});

describe("holdSeat: refusals (409, nothing written)", () => {
  async function expectRefused(
    overrides: (ctx: ReturnType<typeof setup>) => void,
    code: string,
    holdInput: HoldSeatInput = input,
  ) {
    const ctx = setup();
    overrides(ctx);
    await expect(ctx.service.holdSeat(tx, holdInput)).rejects.toMatchObject({
      status: 409,
      code,
    });
    expect(ctx.checkoutRepository.insertHold).not.toHaveBeenCalled();
  }

  it("refuses a currency other than the fee's", () =>
    expectRefused(() => undefined, "CURRENCY_NOT_SUPPORTED", {
      ...input,
      currency: "EUR",
    }));

  it("refuses when the organizer has no open payout account", () =>
    expectRefused(
      (c) =>
        c.payoutAccountRepository.findByOrganizerId.mockResolvedValue(null),
      "ORGANIZER_PAYOUT_UNAVAILABLE",
    ));

  it("refuses when Stripe has not enabled transfers for the account", () =>
    expectRefused(
      (c) =>
        c.payoutAccountRepository.findByOrganizerId.mockResolvedValue({
          ...openAccount,
          transfersEnabled: false,
        }),
      "ORGANIZER_PAYOUT_UNAVAILABLE",
    ));

  it("refuses when the organizer paused (disconnected) the account", () =>
    expectRefused(
      (c) =>
        c.payoutAccountRepository.findByOrganizerId.mockResolvedValue({
          ...openAccount,
          disconnectedAt: new Date("2026-11-20T00:00:00.000Z"),
        }),
      "ORGANIZER_PAYOUT_UNAVAILABLE",
    ));

  it("refuses, never charging 0, when no platform fee is set", () =>
    expectRefused(
      (c) => c.paymentRepository.findFeeInForce.mockResolvedValue(null),
      "PLATFORM_FEE_NOT_SET",
    ));

  it("refuses a buyer who already has the most open holds", () =>
    expectRefused(
      (c) =>
        c.checkoutRepository.countOpenHolds.mockResolvedValue(MAX_OPEN_HOLDS),
      "TOO_MANY_OPEN_HOLDS",
    ));

  it("takes the buyer's lock BEFORE counting, so a request that waits counts the first one's hold", async () => {
    const { service, checkoutRepository } = setup();

    await service.holdSeat(tx, input);

    expect(checkoutRepository.lockUserHolds).toHaveBeenCalledWith(tx, "user-1");
    expect(
      checkoutRepository.lockUserHolds.mock.invocationCallOrder[0],
    ).toBeLessThan(
      checkoutRepository.countOpenHolds.mock.invocationCallOrder[0],
    );
    expect(
      checkoutRepository.countOpenHolds.mock.invocationCallOrder[0],
    ).toBeLessThan(checkoutRepository.insertHold.mock.invocationCallOrder[0]);
  });

  it("does not take the lock for a refusal that comes earlier (nothing to count)", async () => {
    const { service, checkoutRepository, paymentRepository } = setup();
    paymentRepository.findFeeInForce.mockResolvedValue(null);

    await expect(service.holdSeat(tx, input)).rejects.toMatchObject({
      code: "PLATFORM_FEE_NOT_SET",
    });

    expect(checkoutRepository.lockUserHolds).not.toHaveBeenCalled();
  });

  it("still allows a buyer one below the limit", async () => {
    const { service, checkoutRepository } = setup();
    checkoutRepository.countOpenHolds.mockResolvedValue(MAX_OPEN_HOLDS - 1);

    await service.holdSeat(tx, input);

    expect(checkoutRepository.insertHold).toHaveBeenCalled();
  });
});

describe("holdSeat: an earlier hold that ran out but was not released", () => {
  const expired = () =>
    payment({ expiresAt: new Date(NOW.getTime() - 5 * MINUTE) });

  it("gives the same payment a new end when nothing changed, so there stays one PaymentIntent", async () => {
    const { service, checkoutRepository } = setup();
    const old = expired();
    const extended = payment({
      expiresAt: new Date(NOW.getTime() + 15 * MINUTE),
    });
    checkoutRepository.findPendingForEventRegistration.mockResolvedValue(old);
    checkoutRepository.extendHold.mockResolvedValue(extended);

    await expect(service.holdSeat(tx, input)).resolves.toBe(extended);

    expect(checkoutRepository.extendHold).toHaveBeenCalledWith(
      tx,
      "pay-1",
      new Date(NOW.getTime() + 15 * MINUTE),
    );
    expect(checkoutRepository.markCancelled).not.toHaveBeenCalled();
    expect(checkoutRepository.insertHold).not.toHaveBeenCalled();
  });

  it("cancels the old payment and makes a new one when the fee changed meanwhile", async () => {
    const { service, checkoutRepository, paymentRepository } = setup();
    checkoutRepository.findPendingForEventRegistration.mockResolvedValue(
      expired(),
    );
    // A new fee row came into force: another id and amount.
    paymentRepository.findFeeInForce.mockResolvedValue({
      id: "fee-2",
      feeAmount: 7_500,
    });

    await service.holdSeat(tx, input);

    expect(checkoutRepository.extendHold).not.toHaveBeenCalled();
    expect(checkoutRepository.markCancelled).toHaveBeenCalledWith(tx, "pay-1");
    expect(checkoutRepository.insertHold).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        platformFeeSettingId: "fee-2",
        platformFeeAmount: 7_500,
      }),
    );
  });

  it("cancels the old payment and makes a new one when the ticket price changed", async () => {
    const { service, checkoutRepository } = setup();
    checkoutRepository.findPendingForEventRegistration.mockResolvedValue(
      expired(),
    );

    await service.holdSeat(tx, { ...input, itemAmount: 200_000 });

    expect(checkoutRepository.markCancelled).toHaveBeenCalledWith(tx, "pay-1");
    expect(checkoutRepository.insertHold).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ itemAmount: 200_000 }),
    );
  });

  it("makes a new payment when the old one is no longer pending by the time it is extended", async () => {
    const { service, checkoutRepository } = setup();
    checkoutRepository.findPendingForEventRegistration.mockResolvedValue(
      expired(),
    );
    checkoutRepository.extendHold.mockResolvedValue(null);

    await service.holdSeat(tx, input);

    expect(checkoutRepository.markCancelled).toHaveBeenCalledWith(tx, "pay-1");
    expect(checkoutRepository.insertHold).toHaveBeenCalled();
  });

  it("does not let the buyer's own expired hold count towards the open-hold limit", async () => {
    const { service, checkoutRepository } = setup();
    checkoutRepository.findPendingForEventRegistration.mockResolvedValue(
      expired(),
    );
    checkoutRepository.countOpenHolds.mockResolvedValue(0);
    checkoutRepository.extendHold.mockResolvedValue(payment());

    await service.holdSeat(tx, input);

    expect(checkoutRepository.countOpenHolds).toHaveBeenCalledWith(
      tx,
      "user-1",
      NOW,
    );
  });
});

describe("findLiveHold and releaseHold", () => {
  it("findLiveHold answers a pending payment that has not ended, and null for an ended one", async () => {
    const { service, checkoutRepository } = setup();
    const live = payment();
    checkoutRepository.findPendingForEventRegistration.mockResolvedValueOnce(
      live,
    );
    await expect(service.findLiveHold(tx, "reg-1", NOW)).resolves.toBe(live);

    checkoutRepository.findPendingForEventRegistration.mockResolvedValueOnce(
      payment({ expiresAt: new Date(NOW.getTime() - 1) }),
    );
    await expect(service.findLiveHold(tx, "reg-1", NOW)).resolves.toBeNull();

    checkoutRepository.findPendingForEventRegistration.mockResolvedValueOnce(
      null,
    );
    await expect(service.findLiveHold(tx, "reg-1", NOW)).resolves.toBeNull();
  });

  it("releaseHold ends the pending payment, and does nothing when there is none", async () => {
    const { service, checkoutRepository } = setup();
    checkoutRepository.findPendingForEventRegistration.mockResolvedValueOnce(
      payment(),
    );
    await service.releaseHold(tx, "reg-1");
    expect(checkoutRepository.markCancelled).toHaveBeenCalledWith(tx, "pay-1");

    checkoutRepository.markCancelled.mockClear();
    checkoutRepository.findPendingForEventRegistration.mockResolvedValueOnce(
      null,
    );
    await service.releaseHold(tx, "reg-1");
    expect(checkoutRepository.markCancelled).not.toHaveBeenCalled();
  });
});

describe("holdSessionSeat: a seat in a paid session", () => {
  const seatInput = {
    userId: "user-1",
    organizerId: "org-1",
    sessionRegistrationId: "seat-1",
    itemAmount: 49_900,
    currency: "USD",
    at: NOW,
  };
  const seatPayment = (overrides: Partial<Payment> = {}) =>
    payment({
      kind: "session_seat",
      eventRegistrationId: null,
      sessionRegistrationId: "seat-1",
      itemAmount: 49_900,
      totalAmount: 54_900,
      ...overrides,
    });

  it("carries the SAME platform fee as a ticket and holds the seat for 15 minutes", async () => {
    const { service, checkoutRepository, paymentRepository } = setup();

    await service.holdSessionSeat(tx, seatInput);

    expect(paymentRepository.findFeeInForce).toHaveBeenCalledWith("USD", NOW);
    expect(checkoutRepository.insertHold).toHaveBeenCalledWith(tx, {
      kind: "session_seat",
      userId: "user-1",
      organizerId: "org-1",
      sessionRegistrationId: "seat-1",
      itemAmount: 49_900,
      platformFeeSettingId: "fee-1",
      platformFeeAmount: 5_000,
      currency: "USD",
      expiresAt: new Date(NOW.getTime() + 15 * MINUTE),
    });
  });

  it("looks for the open payment of the SESSION registration, never the event's", async () => {
    const { service, checkoutRepository } = setup();

    await service.holdSessionSeat(tx, seatInput);

    expect(
      checkoutRepository.findPendingForSessionRegistration,
    ).toHaveBeenCalledWith(tx, "seat-1");
    expect(
      checkoutRepository.findPendingForEventRegistration,
    ).not.toHaveBeenCalled();
  });

  it("hands back the live hold the buyer already has", async () => {
    const { service, checkoutRepository } = setup();
    const live = seatPayment();
    checkoutRepository.findPendingForSessionRegistration.mockResolvedValue(
      live,
    );

    await expect(service.holdSessionSeat(tx, seatInput)).resolves.toBe(live);
    expect(checkoutRepository.insertHold).not.toHaveBeenCalled();
  });

  it.each([
    [
      "no open payout account",
      (ctx: ReturnType<typeof setup>) =>
        ctx.payoutAccountRepository.findByOrganizerId.mockResolvedValue(null),
      "ORGANIZER_PAYOUT_UNAVAILABLE",
    ],
    [
      "no platform fee set (never charged as 0)",
      (ctx: ReturnType<typeof setup>) =>
        ctx.paymentRepository.findFeeInForce.mockResolvedValue(null),
      "PLATFORM_FEE_NOT_SET",
    ],
    [
      "too many open holds (a ticket hold and a seat hold count together)",
      (ctx: ReturnType<typeof setup>) =>
        ctx.checkoutRepository.countOpenHolds.mockResolvedValue(MAX_OPEN_HOLDS),
      "TOO_MANY_OPEN_HOLDS",
    ],
  ])("refuses with 409 for %s", async (_name, arrange, code) => {
    const ctx = setup();
    arrange(ctx);

    await expect(
      ctx.service.holdSessionSeat(tx, seatInput),
    ).rejects.toMatchObject({ status: 409, code });
    expect(ctx.checkoutRepository.insertHold).not.toHaveBeenCalled();
  });

  it("refuses a currency other than the fee's", async () => {
    const { service, checkoutRepository } = setup();

    await expect(
      service.holdSessionSeat(tx, { ...seatInput, currency: "EUR" }),
    ).rejects.toMatchObject({ status: 409, code: "CURRENCY_NOT_SUPPORTED" });
    expect(checkoutRepository.insertHold).not.toHaveBeenCalled();
  });

  it("extends an ended hold of the same seat when nothing changed, and makes a new payment when the fee changed", async () => {
    const { service, checkoutRepository } = setup();
    const ended = seatPayment({ expiresAt: new Date(NOW.getTime() - MINUTE) });
    checkoutRepository.findPendingForSessionRegistration.mockResolvedValue(
      ended,
    );
    checkoutRepository.extendHold.mockResolvedValue(
      seatPayment({ expiresAt: new Date(NOW.getTime() + 15 * MINUTE) }),
    );

    await service.holdSessionSeat(tx, seatInput);
    expect(checkoutRepository.extendHold).toHaveBeenCalledWith(
      tx,
      "pay-1",
      new Date(NOW.getTime() + 15 * MINUTE),
    );
    expect(checkoutRepository.insertHold).not.toHaveBeenCalled();

    checkoutRepository.extendHold.mockClear();
    checkoutRepository.findPendingForSessionRegistration.mockResolvedValue(
      seatPayment({
        expiresAt: new Date(NOW.getTime() - MINUTE),
        platformFeeAmount: 3_000,
      }),
    );
    await service.holdSessionSeat(tx, seatInput);
    expect(checkoutRepository.extendHold).not.toHaveBeenCalled();
    expect(checkoutRepository.markCancelled).toHaveBeenCalledWith(tx, "pay-1");
    expect(checkoutRepository.insertHold).toHaveBeenCalledTimes(1);
  });

  it("findLiveSessionHold and releaseSessionHold read the session registration's payment", async () => {
    const { service, checkoutRepository } = setup();
    const live = seatPayment();
    checkoutRepository.findPendingForSessionRegistration.mockResolvedValue(
      live,
    );

    await expect(service.findLiveSessionHold(tx, "seat-1", NOW)).resolves.toBe(
      live,
    );
    await service.releaseSessionHold(tx, "seat-1");
    expect(checkoutRepository.markCancelled).toHaveBeenCalledWith(tx, "pay-1");
    expect(
      checkoutRepository.findPendingForEventRegistration,
    ).not.toHaveBeenCalled();
  });
});
