import type { Payment } from "../../../../db/schemas";
import type { DbTransaction } from "../payment-checkout.repository";
import {
  createPaymentHoldSweepService,
  SWEEP_BATCH_SIZE,
  SWEEP_GRACE_MINUTES,
  type PaymentHoldSweepDeps,
} from "../payment-hold-sweep.service";
import type { PaymentIntentView } from "../stripe-payment.gateway";

jest.mock("server-only", () => ({}));
// The service file builds its real instance on import; the real modules would load the database
// client, the env settings and Stripe. Tests build their own service with fakes.
jest.mock("../payment-checkout.repository", () => ({}));
jest.mock("../stripe-payment.gateway", () => ({}));

const NOW = new Date("2026-11-26T10:00:00.000Z");
const MINUTE = 60 * 1000;
const CUTOFF = new Date(NOW.getTime() - SWEEP_GRACE_MINUTES * MINUTE);
const tx = {} as DbTransaction;

const payment = (id: string, overrides: Partial<Payment> = {}): Payment =>
  ({
    id,
    userId: "user-1",
    organizerId: "org-1",
    kind: "event_ticket",
    eventRegistrationId: `reg-${id}`,
    sessionRegistrationId: null,
    itemAmount: 150_000,
    platformFeeSettingId: "fee-1",
    platformFeeAmount: 5_000,
    totalAmount: 155_000,
    currency: "INR",
    stripePaymentIntentId: `pi_${id}`,
    status: "pending",
    failureReason: null,
    refundedAmount: 0,
    // Ended 10 minutes ago: well past the grace.
    expiresAt: new Date(NOW.getTime() - 10 * MINUTE),
    paidAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }) as Payment;

const intent = (
  status: PaymentIntentView["status"],
  id = "pi_a",
): PaymentIntentView => ({
  id,
  status,
  amount: 155_000,
  amountReceived: status === "succeeded" ? 155_000 : 0,
  currency: "inr",
  customerId: "cus_1",
  applicationFeeAmount: 5_000,
  destinationAccountId: "acct_1",
  metadata: { paymentId: "a" },
  clientSecret: null,
  lastError: null,
});

function setup(holds: Payment[] = [payment("a")]) {
  const checkoutRepository = {
    findExpiredPendingHolds: jest.fn().mockResolvedValue(holds),
    transaction: jest.fn((work: (tx: DbTransaction) => Promise<unknown>) =>
      work(tx),
    ),
    // Under the lock the payment is still the one that was listed.
    lockById: jest
      .fn()
      .mockImplementation(
        async (_tx, id: string) => holds.find((hold) => hold.id === id) ?? null,
      ),
    markCancelled: jest.fn().mockResolvedValue({}),
    cancelPendingRegistration: jest.fn().mockResolvedValue({}),
    cancelPendingSessionRegistration: jest.fn().mockResolvedValue(true),
  };
  const gateway = {
    retrievePaymentIntent: jest
      .fn()
      .mockResolvedValue(intent("requires_payment_method")),
    cancelPaymentIntent: jest.fn().mockResolvedValue(intent("canceled")),
  };
  const settlement = {
    settleSucceeded: jest.fn().mockResolvedValue("processed"),
  };
  const service = createPaymentHoldSweepService({
    checkoutRepository,
    gateway,
    settlement,
    now: () => NOW,
  } as unknown as PaymentHoldSweepDeps);
  return { service, checkoutRepository, gateway, settlement };
}

beforeEach(() => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("sweepExpiredHolds: which holds", () => {
  it("looks only at holds that ended more than the grace ago, a batch at a time", async () => {
    const { service, checkoutRepository } = setup([]);

    await service.sweepExpiredHolds();

    expect(checkoutRepository.findExpiredPendingHolds).toHaveBeenCalledWith(
      CUTOFF,
      SWEEP_BATCH_SIZE,
    );
    expect(SWEEP_GRACE_MINUTES).toBe(2);
    expect(SWEEP_BATCH_SIZE).toBe(50);
  });

  it("answers zeros and calls nothing when no hold has ended", async () => {
    const { service, gateway, checkoutRepository } = setup([]);

    await expect(service.sweepExpiredHolds()).resolves.toEqual({
      found: 0,
      released: 0,
      settled: 0,
      skipped: 0,
      failed: 0,
    });
    expect(gateway.retrievePaymentIntent).not.toHaveBeenCalled();
    expect(checkoutRepository.transaction).not.toHaveBeenCalled();
  });
});

describe("sweepExpiredHolds: releasing a hold", () => {
  it("cancels the payment and the held registration together, then the intent on Stripe", async () => {
    const { service, checkoutRepository, gateway } = setup();

    await expect(service.sweepExpiredHolds()).resolves.toEqual({
      found: 1,
      released: 1,
      settled: 0,
      skipped: 0,
      failed: 0,
    });

    expect(checkoutRepository.lockById).toHaveBeenCalledWith(tx, "a");
    expect(checkoutRepository.markCancelled).toHaveBeenCalledWith(tx, "a");
    expect(checkoutRepository.cancelPendingRegistration).toHaveBeenCalledWith(
      tx,
      "reg-a",
      NOW,
    );
    expect(gateway.cancelPaymentIntent).toHaveBeenCalledWith(
      "pi_a",
      "abandoned",
    );
  });

  it("commits the database change BEFORE cancelling on Stripe, never calling Stripe inside the transaction", async () => {
    const { service, checkoutRepository, gateway } = setup();

    await service.sweepExpiredHolds();

    expect(
      checkoutRepository.transaction.mock.invocationCallOrder[0],
    ).toBeLessThan(gateway.cancelPaymentIntent.mock.invocationCallOrder[0]);
    // It asked Stripe how the intent stands first, also before the transaction.
    expect(
      gateway.retrievePaymentIntent.mock.invocationCallOrder[0],
    ).toBeLessThan(checkoutRepository.transaction.mock.invocationCallOrder[0]);
  });

  it("releases a hold that never got an intent without calling Stripe at all", async () => {
    const { service, checkoutRepository, gateway } = setup([
      payment("a", { stripePaymentIntentId: null }),
    ]);

    await expect(service.sweepExpiredHolds()).resolves.toMatchObject({
      released: 1,
    });
    expect(gateway.retrievePaymentIntent).not.toHaveBeenCalled();
    expect(gateway.cancelPaymentIntent).not.toHaveBeenCalled();
    expect(checkoutRepository.markCancelled).toHaveBeenCalled();
  });

  it("releases the seat when Stripe no longer has the intent, with nothing to cancel there", async () => {
    const { service, gateway, checkoutRepository } = setup();
    gateway.retrievePaymentIntent.mockResolvedValue(null);

    await expect(service.sweepExpiredHolds()).resolves.toMatchObject({
      released: 1,
    });
    expect(gateway.cancelPaymentIntent).not.toHaveBeenCalled();
    expect(checkoutRepository.markCancelled).toHaveBeenCalled();
  });

  it("does not cancel an intent that is already cancelled, but still frees the seat", async () => {
    const { service, gateway, checkoutRepository } = setup();
    gateway.retrievePaymentIntent.mockResolvedValue(intent("canceled"));

    await expect(service.sweepExpiredHolds()).resolves.toMatchObject({
      released: 1,
    });
    expect(gateway.cancelPaymentIntent).not.toHaveBeenCalled();
    expect(checkoutRepository.markCancelled).toHaveBeenCalled();
  });

  it("also releases an intent that is waiting for a 3-D Secure step that never came", async () => {
    const { service, gateway } = setup();
    gateway.retrievePaymentIntent.mockResolvedValue(intent("requires_action"));

    await expect(service.sweepExpiredHolds()).resolves.toMatchObject({
      released: 1,
    });
    expect(gateway.cancelPaymentIntent).toHaveBeenCalledWith(
      "pi_a",
      "abandoned",
    );
  });
});

describe("sweepExpiredHolds: a held SESSION seat", () => {
  const seat = payment("s", {
    kind: "session_seat",
    eventRegistrationId: null,
    sessionRegistrationId: "seat-s",
    itemAmount: 49_900,
    totalAmount: 54_900,
  });

  it("frees the seat of the session, not an event registration, and cancels the intent after the commit", async () => {
    const { service, checkoutRepository, gateway } = setup([seat]);

    await expect(service.sweepExpiredHolds()).resolves.toMatchObject({
      found: 1,
      released: 1,
    });

    expect(checkoutRepository.markCancelled).toHaveBeenCalledWith(tx, "s");
    expect(
      checkoutRepository.cancelPendingSessionRegistration,
    ).toHaveBeenCalledWith(tx, "seat-s", NOW);
    expect(checkoutRepository.cancelPendingRegistration).not.toHaveBeenCalled();
    expect(gateway.cancelPaymentIntent).toHaveBeenCalledWith(
      "pi_s",
      "abandoned",
    );
  });

  it("settles a seat whose payment succeeded on Stripe but whose webhook was lost, instead of releasing it", async () => {
    const { service, checkoutRepository, gateway, settlement } = setup([seat]);
    gateway.retrievePaymentIntent.mockResolvedValue({
      ...intent("succeeded", "pi_s"),
      metadata: { paymentId: "s" },
    });

    await expect(service.sweepExpiredHolds()).resolves.toMatchObject({
      settled: 1,
      released: 0,
    });

    expect(settlement.settleSucceeded).toHaveBeenCalledWith(
      expect.objectContaining({ paymentId: "s", source: { kind: "sync" } }),
    );
    expect(
      checkoutRepository.cancelPendingSessionRegistration,
    ).not.toHaveBeenCalled();
  });
});

describe("sweepExpiredHolds: money that is still on its way is never touched", () => {
  it("skips a hold whose intent is still processing: the webhook decides, nothing is written or cancelled", async () => {
    const { service, checkoutRepository, gateway, settlement } = setup();
    gateway.retrievePaymentIntent.mockResolvedValue(intent("processing"));

    await expect(service.sweepExpiredHolds()).resolves.toEqual({
      found: 1,
      released: 0,
      settled: 0,
      skipped: 1,
      failed: 0,
    });
    expect(checkoutRepository.transaction).not.toHaveBeenCalled();
    expect(gateway.cancelPaymentIntent).not.toHaveBeenCalled();
    expect(settlement.settleSucceeded).not.toHaveBeenCalled();
  });
});

describe("sweepExpiredHolds: a payment Stripe says succeeded but no webhook ever reported", () => {
  it("applies it exactly as the webhook would, and counts it as settled, not released", async () => {
    const { service, gateway, settlement } = setup();
    gateway.retrievePaymentIntent.mockResolvedValue(intent("succeeded"));

    await expect(service.sweepExpiredHolds()).resolves.toEqual({
      found: 1,
      released: 0,
      settled: 1,
      skipped: 0,
      failed: 0,
    });
    expect(settlement.settleSucceeded).toHaveBeenCalledTimes(1);
    expect(settlement.settleSucceeded).toHaveBeenCalledWith({
      intent: expect.objectContaining({ id: "pi_a", status: "succeeded" }),
      paymentId: "a",
      source: { kind: "sync" },
    });
  });

  it("never cancels or releases a payment that is already paid", async () => {
    const { service, checkoutRepository, gateway } = setup();
    gateway.retrievePaymentIntent.mockResolvedValue(intent("succeeded"));

    await service.sweepExpiredHolds();

    expect(checkoutRepository.transaction).not.toHaveBeenCalled();
    expect(checkoutRepository.markCancelled).not.toHaveBeenCalled();
    expect(checkoutRepository.cancelPendingRegistration).not.toHaveBeenCalled();
    expect(gateway.cancelPaymentIntent).not.toHaveBeenCalled();
  });

  it("leaves an intent that carries another payment's id alone", async () => {
    const { service, gateway, settlement } = setup();
    gateway.retrievePaymentIntent.mockResolvedValue({
      ...intent("succeeded"),
      metadata: { paymentId: "another" },
    });

    await expect(service.sweepExpiredHolds()).resolves.toMatchObject({
      settled: 0,
      skipped: 1,
    });
    expect(settlement.settleSucceeded).not.toHaveBeenCalled();
  });

  it("counts a payment whose settling failed as failed, so the next run tries again", async () => {
    const { service, gateway, settlement } = setup();
    gateway.retrievePaymentIntent.mockResolvedValue(intent("succeeded"));
    settlement.settleSucceeded.mockRejectedValue(new Error("db down"));

    await expect(service.sweepExpiredHolds()).resolves.toMatchObject({
      settled: 0,
      failed: 1,
    });
  });

  it("settles some and releases others in the same run", async () => {
    const { service, gateway, settlement } = setup([
      payment("a"),
      payment("b"),
    ]);
    gateway.retrievePaymentIntent.mockImplementation(async (id: string) =>
      id === "pi_a"
        ? { ...intent("succeeded", "pi_a"), metadata: { paymentId: "a" } }
        : { ...intent("requires_payment_method", "pi_b") },
    );

    await expect(service.sweepExpiredHolds()).resolves.toEqual({
      found: 2,
      released: 1,
      settled: 1,
      skipped: 0,
      failed: 0,
    });
    expect(settlement.settleSucceeded).toHaveBeenCalledTimes(1);
  });
});

describe("sweepExpiredHolds: it checks again under the lock", () => {
  it("skips a payment that is no longer pending (paid or cancelled since the list was read)", async () => {
    const { service, checkoutRepository, gateway } = setup();
    checkoutRepository.lockById.mockResolvedValue(
      payment("a", { status: "succeeded", paidAt: NOW }),
    );

    await expect(service.sweepExpiredHolds()).resolves.toMatchObject({
      released: 0,
      skipped: 1,
    });
    expect(checkoutRepository.markCancelled).not.toHaveBeenCalled();
    expect(checkoutRepository.cancelPendingRegistration).not.toHaveBeenCalled();
    // The intent is left as it is: nothing was released.
    expect(gateway.cancelPaymentIntent).not.toHaveBeenCalled();
  });

  it("skips a hold the buyer extended a moment ago, and leaves its intent alone", async () => {
    const { service, checkoutRepository, gateway } = setup();
    checkoutRepository.lockById.mockResolvedValue(
      payment("a", { expiresAt: new Date(NOW.getTime() + 15 * MINUTE) }),
    );

    await expect(service.sweepExpiredHolds()).resolves.toMatchObject({
      released: 0,
      skipped: 1,
    });
    expect(checkoutRepository.markCancelled).not.toHaveBeenCalled();
    expect(gateway.cancelPaymentIntent).not.toHaveBeenCalled();
  });

  it("skips a payment that vanished", async () => {
    const { service, checkoutRepository } = setup();
    checkoutRepository.lockById.mockResolvedValue(null);

    await expect(service.sweepExpiredHolds()).resolves.toMatchObject({
      skipped: 1,
    });
    expect(checkoutRepository.markCancelled).not.toHaveBeenCalled();
  });
});

describe("sweepExpiredHolds: when something fails", () => {
  it("still counts the hold as released when only the Stripe cancel fails: the seat is already free", async () => {
    const { service, gateway, checkoutRepository } = setup();
    gateway.cancelPaymentIntent.mockRejectedValue(new Error("network down"));

    await expect(service.sweepExpiredHolds()).resolves.toEqual({
      found: 1,
      released: 1,
      settled: 0,
      skipped: 0,
      failed: 0,
    });
    expect(checkoutRepository.markCancelled).toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
  });

  it("counts a hold as failed, changing nothing, when Stripe cannot be asked", async () => {
    const { service, gateway, checkoutRepository } = setup();
    gateway.retrievePaymentIntent.mockRejectedValue(new Error("timeout"));

    await expect(service.sweepExpiredHolds()).resolves.toEqual({
      found: 1,
      released: 0,
      settled: 0,
      skipped: 0,
      failed: 1,
    });
    expect(checkoutRepository.transaction).not.toHaveBeenCalled();
  });

  it("counts a hold as failed, cancelling nothing on Stripe, when the database fails", async () => {
    const { service, gateway, checkoutRepository } = setup();
    checkoutRepository.transaction.mockRejectedValue(new Error("db down"));

    await expect(service.sweepExpiredHolds()).resolves.toMatchObject({
      released: 0,
      failed: 1,
    });
    expect(gateway.cancelPaymentIntent).not.toHaveBeenCalled();
  });

  it("never lets one failing hold stop the rest", async () => {
    const holds = [payment("a"), payment("b"), payment("c")];
    const { service, gateway, checkoutRepository } = setup(holds);
    // The first hold's Stripe lookup fails; the others work.
    gateway.retrievePaymentIntent
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValue(intent("requires_payment_method"));

    await expect(service.sweepExpiredHolds()).resolves.toEqual({
      found: 3,
      released: 2,
      settled: 0,
      skipped: 0,
      failed: 1,
    });
    expect(checkoutRepository.markCancelled).toHaveBeenCalledTimes(2);
    expect(checkoutRepository.markCancelled).not.toHaveBeenCalledWith(tx, "a");
  });

  it("logs only ids and counts, never a person or a secret", async () => {
    const { service, gateway } = setup();
    gateway.retrievePaymentIntent.mockRejectedValue(new Error("timeout"));

    await service.sweepExpiredHolds();

    const logged = JSON.stringify((console.error as jest.Mock).mock.calls);
    expect(logged).not.toMatch(/user-1|cus_1|acct_1|secret/);
  });

  it("is safe to run twice: a released hold is no longer on the list", async () => {
    const { service, checkoutRepository } = setup();
    await service.sweepExpiredHolds();
    // The second run finds nothing: the first one cancelled it.
    checkoutRepository.findExpiredPendingHolds.mockResolvedValue([]);

    await expect(service.sweepExpiredHolds()).resolves.toEqual({
      found: 0,
      released: 0,
      settled: 0,
      skipped: 0,
      failed: 0,
    });
    expect(checkoutRepository.markCancelled).toHaveBeenCalledTimes(1);
  });

  it("releases several holds in one run and counts them", async () => {
    const { service, checkoutRepository } = setup([payment("a"), payment("b")]);

    await expect(service.sweepExpiredHolds()).resolves.toEqual({
      found: 2,
      released: 2,
      settled: 0,
      skipped: 0,
      failed: 0,
    });
    expect(checkoutRepository.cancelPendingRegistration).toHaveBeenCalledWith(
      tx,
      "reg-b",
      NOW,
    );
  });
});
