import type { Payment } from "../../../../db/schemas";
import {
  paymentIntentResponseSchema,
  paymentStatusResponseSchema,
} from "../../schemas/payment-checkout.schemas";
import {
  createPaymentCheckoutService,
  type PaymentCheckoutServiceDeps,
} from "../payment-checkout.service";
import type {
  DbTransaction,
  PaymentDetails,
} from "../payment-checkout.repository";
import type { PaymentIntentView } from "../stripe-payment.gateway";

jest.mock("server-only", () => ({}));
// The service file builds its real instance on import; the real modules would load the database
// client, the env settings and Stripe. Tests build their own service with fakes.
jest.mock("../payment-checkout.repository", () => ({}));
jest.mock("../payout-account.repository", () => ({}));
jest.mock("../stripe-payment.gateway", () => ({}));
jest.mock("../stripe-customer.service", () => ({}));

const NOW = new Date("2026-11-26T10:00:00.000Z");
const MINUTE = 60 * 1000;
const tx = {} as DbTransaction;

const actor = { id: "user-1" };
const PAYMENT_ID = "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d";
const ACCOUNT = "acct_org1";
const EVENT_ID = "8c1f4f6e-2f4b-4c43-9a59-0d6f2a1b7e10";

const payment = (overrides: Partial<Payment> = {}): Payment =>
  ({
    id: PAYMENT_ID,
    userId: "user-1",
    organizerId: "org-1",
    kind: "event_ticket",
    eventRegistrationId: "reg-1",
    sessionRegistrationId: null,
    itemAmount: 150_000,
    platformFeeSettingId: "fee-1",
    platformFeeAmount: 5_000,
    totalAmount: 155_000,
    currency: "INR",
    stripePaymentIntentId: null,
    status: "pending",
    failureReason: null,
    refundedAmount: 0,
    expiresAt: new Date(NOW.getTime() + 10 * MINUTE),
    paidAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  }) as Payment;

const details = (
  paymentOverrides: Partial<Payment> = {},
  rest: Partial<Omit<PaymentDetails, "payment">> = {},
): PaymentDetails => ({
  payment: payment(paymentOverrides),
  registrationId: "reg-1",
  registrationStatus: "pending_payment",
  event: {
    id: EVENT_ID,
    slug: "fintech-forum",
    title: "Fintech Forum",
    status: "published",
    endAt: new Date(NOW.getTime() + 24 * 60 * MINUTE),
  },
  session: null,
  ...rest,
});

const intent = (
  overrides: Partial<PaymentIntentView> = {},
): PaymentIntentView => ({
  id: "pi_1",
  status: "requires_payment_method",
  amount: 155_000,
  amountReceived: 0,
  currency: "inr",
  customerId: "cus_1",
  applicationFeeAmount: 5_000,
  destinationAccountId: ACCOUNT,
  metadata: { paymentId: PAYMENT_ID },
  clientSecret: "pi_1_secret_abc",
  lastError: null,
  ...overrides,
});

const openAccount = {
  stripeAccountId: ACCOUNT,
  transfersEnabled: true,
  disconnectedAt: null,
};

function setup() {
  const checkoutRepository = {
    transaction: jest.fn((work: (tx: DbTransaction) => Promise<unknown>) =>
      work(tx),
    ),
    findOwnedDetails: jest.fn().mockResolvedValue(details()),
    lockById: jest.fn().mockResolvedValue(payment()),
    attachPaymentIntent: jest.fn().mockResolvedValue(true),
    swapPaymentIntent: jest.fn().mockResolvedValue(true),
    markCancelled: jest
      .fn()
      .mockResolvedValue(payment({ status: "cancelled" })),
    cancelPendingRegistration: jest.fn().mockResolvedValue({}),
    cancelPendingSessionRegistration: jest.fn().mockResolvedValue(true),
  };
  const payoutAccountRepository = {
    findByOrganizerId: jest.fn().mockResolvedValue(openAccount),
  };
  const customers = {
    getOrCreateStripeCustomer: jest.fn().mockResolvedValue("cus_1"),
  };
  const gateway = {
    createPaymentIntent: jest.fn().mockResolvedValue(intent()),
    retrievePaymentIntent: jest.fn().mockResolvedValue(intent()),
    cancelPaymentIntent: jest
      .fn()
      .mockResolvedValue(intent({ status: "canceled" })),
  };
  const settlement = {
    settleSucceeded: jest.fn().mockResolvedValue("processed"),
  };
  const service = createPaymentCheckoutService({
    checkoutRepository,
    payoutAccountRepository,
    customers,
    gateway,
    settlement,
    now: () => NOW,
  } as unknown as PaymentCheckoutServiceDeps);
  return {
    service,
    checkoutRepository,
    payoutAccountRepository,
    customers,
    gateway,
    settlement,
  };
}

type Ctx = ReturnType<typeof setup>;

beforeEach(() => {
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe("getMyPayment", () => {
  it("answers the buyer's own payment in numbers and words, matching the response schema", async () => {
    const { service, checkoutRepository } = setup();

    const dto = await service.getMyPayment(actor, PAYMENT_ID);

    expect(checkoutRepository.findOwnedDetails).toHaveBeenCalledWith(
      PAYMENT_ID,
      "user-1",
    );
    expect(dto).toMatchObject({
      id: PAYMENT_ID,
      status: "pending",
      expired: false,
      itemAmount: 150_000,
      platformFeeAmount: 5_000,
      totalAmount: 155_000,
      currency: "INR",
      registrationStatus: "pending_payment",
      event: { slug: "fintech-forum", title: "Fintech Forum" },
    });
    expect(() => paymentStatusResponseSchema.parse(dto)).not.toThrow();
    // Never a Stripe id, the user, or the organizer.
    expect(JSON.stringify(dto)).not.toMatch(/pi_|acct_|cus_|user-1|org-1/);
  });

  it("says a pending payment past its hold is expired, with the server's clock", async () => {
    const { service, checkoutRepository } = setup();
    checkoutRepository.findOwnedDetails.mockResolvedValue(
      details({ expiresAt: new Date(NOW.getTime() - 1) }),
    );

    await expect(
      service.getMyPayment(actor, PAYMENT_ID),
    ).resolves.toMatchObject({ status: "pending", expired: true });
  });

  it("never calls a paid or cancelled payment expired", async () => {
    const { service, checkoutRepository } = setup();
    checkoutRepository.findOwnedDetails.mockResolvedValue(
      details({
        status: "succeeded",
        paidAt: NOW,
        expiresAt: new Date(NOW.getTime() - HOUR),
      }),
    );

    await expect(
      service.getMyPayment(actor, PAYMENT_ID),
    ).resolves.toMatchObject({ status: "succeeded", expired: false });
  });

  it("answers 404 for someone else's payment and for an unknown id alike", async () => {
    const { service, checkoutRepository } = setup();
    checkoutRepository.findOwnedDetails.mockResolvedValue(null);

    await expect(service.getMyPayment(actor, PAYMENT_ID)).rejects.toMatchObject(
      { status: 404 },
    );
  });
});

const HOUR = 60 * MINUTE;

describe("createOrReuseIntent: a new intent", () => {
  it("makes the destination charge from OUR row and the organizer's open account", async () => {
    const { service, gateway, customers } = setup();

    await service.createOrReuseIntent(actor, PAYMENT_ID);

    expect(customers.getOrCreateStripeCustomer).toHaveBeenCalledWith("user-1");
    expect(gateway.createPaymentIntent).toHaveBeenCalledWith({
      paymentId: PAYMENT_ID,
      userId: "user-1",
      eventId: EVENT_ID,
      amount: 155_000,
      currency: "INR",
      customerId: "cus_1",
      platformFeeAmount: 5_000,
      destinationAccountId: ACCOUNT,
      idempotencyKey: `payment:${PAYMENT_ID}:${ACCOUNT}`,
    });
  });

  it("stores the intent id and answers the client secret with the amounts, never the intent id", async () => {
    const { service, checkoutRepository } = setup();

    const dto = await service.createOrReuseIntent(actor, PAYMENT_ID);

    expect(checkoutRepository.attachPaymentIntent).toHaveBeenCalledWith(
      PAYMENT_ID,
      "pi_1",
    );
    expect(dto).toEqual({
      paymentId: PAYMENT_ID,
      clientSecret: "pi_1_secret_abc",
      expiresAt: new Date(NOW.getTime() + 10 * MINUTE).toISOString(),
      itemAmount: 150_000,
      platformFeeAmount: 5_000,
      totalAmount: 155_000,
      currency: "INR",
    });
    expect(() => paymentIntentResponseSchema.parse(dto)).not.toThrow();
    expect(JSON.stringify(dto)).not.toContain('pi_1"');
  });

  it("never logs the client secret", async () => {
    const { service } = setup();

    await service.createOrReuseIntent(actor, PAYMENT_ID);

    expect(
      JSON.stringify((console.error as jest.Mock).mock.calls),
    ).not.toContain("secret");
  });

  it("makes the intent when Stripe no longer has the one the payment remembers", async () => {
    const { service, checkoutRepository, gateway } = setup();
    checkoutRepository.findOwnedDetails.mockResolvedValue(
      details({ stripePaymentIntentId: "pi_gone" }),
    );
    gateway.retrievePaymentIntent.mockResolvedValue(null);

    await service.createOrReuseIntent(actor, PAYMENT_ID);

    expect(gateway.createPaymentIntent).toHaveBeenCalled();
    // Nothing to replace: the missing intent is simply not there, so it is attached, not swapped.
    expect(checkoutRepository.attachPaymentIntent).toHaveBeenCalled();
    expect(checkoutRepository.swapPaymentIntent).not.toHaveBeenCalled();
  });
});

describe("createOrReuseIntent: reusing the intent", () => {
  function withIntent(existing: PaymentIntentView | null) {
    const ctx = setup();
    ctx.checkoutRepository.findOwnedDetails.mockResolvedValue(
      details({ stripePaymentIntentId: "pi_1" }),
    );
    ctx.gateway.retrievePaymentIntent.mockResolvedValue(existing);
    return ctx;
  }

  it("hands back the same intent after a page refresh: no second intent, no customer call", async () => {
    const { service, gateway, customers, checkoutRepository } =
      withIntent(intent());

    const dto = await service.createOrReuseIntent(actor, PAYMENT_ID);

    expect(dto.clientSecret).toBe("pi_1_secret_abc");
    expect(gateway.createPaymentIntent).not.toHaveBeenCalled();
    expect(customers.getOrCreateStripeCustomer).not.toHaveBeenCalled();
    expect(checkoutRepository.attachPaymentIntent).not.toHaveBeenCalled();
  });

  it("reuses an intent that is waiting for a 3-D Secure step too", async () => {
    const { service, gateway } = withIntent(
      intent({ status: "requires_action" }),
    );

    await expect(
      service.createOrReuseIntent(actor, PAYMENT_ID),
    ).resolves.toMatchObject({ clientSecret: "pi_1_secret_abc" });
    expect(gateway.createPaymentIntent).not.toHaveBeenCalled();
  });

  it("answers PAYMENT_ALREADY_PAID when the intent has already succeeded (the webhook will confirm)", async () => {
    const { service, gateway } = withIntent(intent({ status: "succeeded" }));

    await expect(
      service.createOrReuseIntent(actor, PAYMENT_ID),
    ).rejects.toMatchObject({ status: 409, code: "PAYMENT_ALREADY_PAID" });
    expect(gateway.createPaymentIntent).not.toHaveBeenCalled();
  });

  it("answers PAYMENT_PROCESSING while the money is on its way", async () => {
    const { service } = withIntent(intent({ status: "processing" }));

    await expect(
      service.createOrReuseIntent(actor, PAYMENT_ID),
    ).rejects.toMatchObject({ status: 409, code: "PAYMENT_PROCESSING" });
  });

  it("answers HOLD_EXPIRED when the intent was cancelled on Stripe", async () => {
    const { service, gateway } = withIntent(intent({ status: "canceled" }));

    await expect(
      service.createOrReuseIntent(actor, PAYMENT_ID),
    ).rejects.toMatchObject({ status: 409, code: "HOLD_EXPIRED" });
    expect(gateway.createPaymentIntent).not.toHaveBeenCalled();
  });

  describe("when the organizer's account changed since the intent was made", () => {
    const moved = () => intent({ destinationAccountId: "acct_old" });

    it("makes a new intent for the new account, swaps it in, and cancels the old one", async () => {
      const { service, gateway, checkoutRepository } = withIntent(moved());
      gateway.createPaymentIntent.mockResolvedValue(
        intent({ id: "pi_2", clientSecret: "pi_2_secret_xyz" }),
      );

      const dto = await service.createOrReuseIntent(actor, PAYMENT_ID);

      expect(gateway.createPaymentIntent).toHaveBeenCalledWith(
        expect.objectContaining({
          destinationAccountId: ACCOUNT,
          // A new account is a new key: Stripe would otherwise hand the OLD intent back.
          idempotencyKey: `payment:${PAYMENT_ID}:${ACCOUNT}`,
        }),
      );
      expect(checkoutRepository.swapPaymentIntent).toHaveBeenCalledWith(
        PAYMENT_ID,
        "pi_1",
        "pi_2",
      );
      expect(checkoutRepository.attachPaymentIntent).not.toHaveBeenCalled();
      expect(gateway.cancelPaymentIntent).toHaveBeenCalledWith(
        "pi_1",
        "abandoned",
      );
      expect(dto.clientSecret).toBe("pi_2_secret_xyz");
    });

    it("only cancels the old intent AFTER the new one is safely stored", async () => {
      const { service, gateway, checkoutRepository } = withIntent(moved());
      gateway.createPaymentIntent.mockResolvedValue(intent({ id: "pi_2" }));

      await service.createOrReuseIntent(actor, PAYMENT_ID);

      expect(
        checkoutRepository.swapPaymentIntent.mock.invocationCallOrder[0],
      ).toBeLessThan(gateway.cancelPaymentIntent.mock.invocationCallOrder[0]);
    });
  });
});

describe("createOrReuseIntent: two requests at once", () => {
  it("uses the intent the other request stored, and drops its own if it differs", async () => {
    const { service, checkoutRepository, gateway } = setup();
    // First read: nothing stored. Second read (after losing the race): the other's intent.
    checkoutRepository.findOwnedDetails
      .mockResolvedValueOnce(details())
      .mockResolvedValueOnce(details({ stripePaymentIntentId: "pi_other" }));
    gateway.createPaymentIntent.mockResolvedValue(intent({ id: "pi_mine" }));
    checkoutRepository.attachPaymentIntent.mockResolvedValue(false);
    gateway.retrievePaymentIntent.mockResolvedValue(
      intent({ id: "pi_other", clientSecret: "pi_other_secret" }),
    );

    const dto = await service.createOrReuseIntent(actor, PAYMENT_ID);

    expect(gateway.cancelPaymentIntent).toHaveBeenCalledWith(
      "pi_mine",
      "duplicate",
    );
    expect(gateway.retrievePaymentIntent).toHaveBeenCalledWith("pi_other");
    expect(dto.clientSecret).toBe("pi_other_secret");
  });
});

describe("createOrReuseIntent: refusals (409 or 404, Stripe never called)", () => {
  async function expectRefused(
    arrange: (ctx: Ctx) => void,
    expected: { status: number; code?: string },
  ) {
    const ctx = setup();
    arrange(ctx);
    await expect(
      ctx.service.createOrReuseIntent(actor, PAYMENT_ID),
    ).rejects.toMatchObject(expected);
    expect(ctx.gateway.createPaymentIntent).not.toHaveBeenCalled();
    expect(ctx.gateway.retrievePaymentIntent).not.toHaveBeenCalled();
    expect(ctx.customers.getOrCreateStripeCustomer).not.toHaveBeenCalled();
  }

  it("404 for someone else's payment", () =>
    expectRefused(
      (c) => c.checkoutRepository.findOwnedDetails.mockResolvedValue(null),
      {
        status: 404,
      },
    ));

  it.each(["succeeded", "refunded"] as const)(
    "PAYMENT_ALREADY_PAID for a %s payment",
    (status) =>
      expectRefused(
        (c) =>
          c.checkoutRepository.findOwnedDetails.mockResolvedValue(
            details({
              status,
              paidAt: NOW,
              refundedAmount: status === "refunded" ? 155_000 : 0,
            }),
          ),
        { status: 409, code: "PAYMENT_ALREADY_PAID" },
      ),
  );

  it("HOLD_EXPIRED for a cancelled payment", () =>
    expectRefused(
      (c) =>
        c.checkoutRepository.findOwnedDetails.mockResolvedValue(
          details({ status: "cancelled" }),
        ),
      { status: 409, code: "HOLD_EXPIRED" },
    ));

  it("HOLD_EXPIRED when the hold ran out, even though nothing released it yet", () =>
    expectRefused(
      (c) =>
        c.checkoutRepository.findOwnedDetails.mockResolvedValue(
          details({ expiresAt: new Date(NOW.getTime() - 1) }),
        ),
      { status: 409, code: "HOLD_EXPIRED" },
    ));

  it("HOLD_EXPIRED when the registration is no longer waiting for this payment", () =>
    expectRefused(
      (c) =>
        c.checkoutRepository.findOwnedDetails.mockResolvedValue(
          details({}, { registrationStatus: "cancelled" }),
        ),
      { status: 409, code: "HOLD_EXPIRED" },
    ));

  it("EVENT_CANCELLED when the organizer cancelled the event meanwhile", () =>
    expectRefused(
      (c) =>
        c.checkoutRepository.findOwnedDetails.mockResolvedValue(
          details(
            {},
            {
              event: {
                id: EVENT_ID,
                slug: "s",
                title: "t",
                status: "cancelled",
                endAt: new Date(NOW.getTime() + HOUR),
              },
            },
          ),
        ),
      { status: 409, code: "EVENT_CANCELLED" },
    ));

  it("EVENT_ENDED when the event is over", () =>
    expectRefused(
      (c) =>
        c.checkoutRepository.findOwnedDetails.mockResolvedValue(
          details(
            {},
            {
              event: {
                id: EVENT_ID,
                slug: "s",
                title: "t",
                status: "published",
                endAt: new Date(NOW.getTime() - 1),
              },
            },
          ),
        ),
      { status: 409, code: "EVENT_ENDED" },
    ));

  it.each([
    ["no open account", null],
    ["transfers not enabled", { ...openAccount, transfersEnabled: false }],
    ["a paused account", { ...openAccount, disconnectedAt: new Date() }],
  ])("ORGANIZER_PAYOUT_UNAVAILABLE with %s", (_name, account) =>
    expectRefused(
      (c) =>
        c.payoutAccountRepository.findByOrganizerId.mockResolvedValue(account),
      { status: 409, code: "ORGANIZER_PAYOUT_UNAVAILABLE" },
    ),
  );
});

describe("createOrReuseIntent: when Stripe fails", () => {
  it("answers 503 STRIPE_UNAVAILABLE and stores nothing when making the intent fails", async () => {
    const { service, gateway, checkoutRepository } = setup();
    gateway.createPaymentIntent.mockRejectedValue(new Error("network down"));

    await expect(
      service.createOrReuseIntent(actor, PAYMENT_ID),
    ).rejects.toMatchObject({ status: 503, code: "STRIPE_UNAVAILABLE" });
    expect(checkoutRepository.attachPaymentIntent).not.toHaveBeenCalled();
  });

  it("answers 503 when reading the existing intent fails, instead of making a second one", async () => {
    const { service, gateway, checkoutRepository } = setup();
    checkoutRepository.findOwnedDetails.mockResolvedValue(
      details({ stripePaymentIntentId: "pi_1" }),
    );
    gateway.retrievePaymentIntent.mockRejectedValue(new Error("timeout"));

    await expect(
      service.createOrReuseIntent(actor, PAYMENT_ID),
    ).rejects.toMatchObject({ status: 503, code: "STRIPE_UNAVAILABLE" });
    expect(gateway.createPaymentIntent).not.toHaveBeenCalled();
  });

  it("answers 503, not a broken response, when Stripe returns an intent without a secret", async () => {
    const { service, gateway } = setup();
    gateway.createPaymentIntent.mockResolvedValue(
      intent({ clientSecret: null }),
    );

    await expect(
      service.createOrReuseIntent(actor, PAYMENT_ID),
    ).rejects.toMatchObject({ status: 503, code: "STRIPE_UNAVAILABLE" });
  });
});

describe("a paid session seat", () => {
  const SESSION_ID = "4d5e6f7a-8b9c-4d0e-9f1a-3b4c5d6e7f8a";
  const SEAT_ID = "5e6f7a8b-9c0d-4e1f-8a2b-4c5d6e7f8a9b";

  /** The seat's payment (₹499 + the ₹50 fee) and its session, which starts in an hour. */
  const seatDetails = (
    session: Partial<NonNullable<PaymentDetails["session"]>> = {},
  ) =>
    details(
      {
        kind: "session_seat",
        eventRegistrationId: null,
        sessionRegistrationId: SEAT_ID,
        itemAmount: 49_900,
        totalAmount: 54_900,
      },
      {
        registrationId: SEAT_ID,
        session: {
          id: SESSION_ID,
          title: "Building offline-first apps",
          status: "scheduled",
          startAt: new Date(NOW.getTime() + HOUR),
          ...session,
        },
      },
    );

  it("answers the kind and the session, matching the response schema, with no ids of Stripe", async () => {
    const { service, checkoutRepository } = setup();
    checkoutRepository.findOwnedDetails.mockResolvedValue(seatDetails());

    const dto = await service.getMyPayment(actor, PAYMENT_ID);

    expect(dto).toMatchObject({
      kind: "session_seat",
      itemAmount: 49_900,
      platformFeeAmount: 5_000,
      totalAmount: 54_900,
      event: { slug: "fintech-forum", title: "Fintech Forum" },
      session: { id: SESSION_ID, title: "Building offline-first apps" },
    });
    expect(() => paymentStatusResponseSchema.parse(dto)).not.toThrow();
    expect(JSON.stringify(dto)).not.toMatch(/pi_|acct_|cus_|user-1|org-1/);
  });

  it("answers no session for an event ticket", async () => {
    const { service } = setup();

    await expect(
      service.getMyPayment(actor, PAYMENT_ID),
    ).resolves.toMatchObject({ kind: "event_ticket", session: null });
  });

  it("makes the destination charge WITH the fee and tells Stripe which session it is for", async () => {
    const { service, gateway, checkoutRepository } = setup();
    checkoutRepository.findOwnedDetails.mockResolvedValue(seatDetails());

    await service.createOrReuseIntent(actor, PAYMENT_ID);

    expect(gateway.createPaymentIntent).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentId: PAYMENT_ID,
        eventId: EVENT_ID,
        sessionId: SESSION_ID,
        amount: 54_900,
        platformFeeAmount: 5_000,
        destinationAccountId: ACCOUNT,
      }),
    );
  });

  it.each([
    ["SESSION_CANCELLED", { status: "cancelled" as const }],
    ["SESSION_STARTED", { startAt: new Date(NOW.getTime() - MINUTE) }],
  ])("answers 409 %s and never calls Stripe", async (code, session) => {
    const { service, gateway, checkoutRepository } = setup();
    checkoutRepository.findOwnedDetails.mockResolvedValue(seatDetails(session));

    await expect(
      service.createOrReuseIntent(actor, PAYMENT_ID),
    ).rejects.toMatchObject({ status: 409, code });
    expect(gateway.createPaymentIntent).not.toHaveBeenCalled();
    expect(gateway.retrievePaymentIntent).not.toHaveBeenCalled();
  });

  it("lets go of the SESSION seat, not an event registration, when the buyer cancels the payment", async () => {
    const { service, checkoutRepository } = setup();
    const held = seatDetails();
    const cancelled = {
      ...seatDetails(),
      payment: { ...held.payment, status: "cancelled" as const },
      registrationStatus: "cancelled" as const,
    };
    checkoutRepository.findOwnedDetails
      .mockResolvedValueOnce(held)
      .mockResolvedValueOnce(cancelled);
    checkoutRepository.lockById.mockResolvedValue(held.payment);

    await service.cancelMyPayment(actor, PAYMENT_ID);

    expect(
      checkoutRepository.cancelPendingSessionRegistration,
    ).toHaveBeenCalledWith(tx, SEAT_ID, NOW);
    expect(checkoutRepository.cancelPendingRegistration).not.toHaveBeenCalled();
  });
});

describe("cancelMyPayment", () => {
  /** A pending payment that has an intent, which is then read back cancelled. */
  function setupCancel(intentStatus: PaymentIntentView["status"] | null) {
    const ctx = setup();
    ctx.checkoutRepository.findOwnedDetails
      .mockResolvedValueOnce(details({ stripePaymentIntentId: "pi_1" }))
      .mockResolvedValueOnce(
        details(
          { stripePaymentIntentId: "pi_1", status: "cancelled" },
          {
            registrationStatus: "cancelled",
          },
        ),
      );
    ctx.gateway.retrievePaymentIntent.mockResolvedValue(
      intentStatus ? intent({ status: intentStatus }) : null,
    );
    return ctx;
  }

  it("cancels the intent on Stripe FIRST, then ends the payment and the registration in one transaction", async () => {
    const { service, gateway, checkoutRepository } = setupCancel(
      "requires_payment_method",
    );

    const dto = await service.cancelMyPayment(actor, PAYMENT_ID);

    expect(gateway.cancelPaymentIntent).toHaveBeenCalledWith(
      "pi_1",
      "requested_by_customer",
    );
    expect(checkoutRepository.lockById).toHaveBeenCalledWith(tx, PAYMENT_ID);
    expect(checkoutRepository.markCancelled).toHaveBeenCalledWith(
      tx,
      PAYMENT_ID,
    );
    expect(checkoutRepository.cancelPendingRegistration).toHaveBeenCalledWith(
      tx,
      "reg-1",
      NOW,
    );
    // Stripe is never called inside the database transaction.
    expect(
      gateway.cancelPaymentIntent.mock.invocationCallOrder[0],
    ).toBeLessThan(checkoutRepository.transaction.mock.invocationCallOrder[0]);
    expect(dto).toMatchObject({
      status: "cancelled",
      registrationStatus: "cancelled",
    });
  });

  it("does not cancel an intent that Stripe already cancelled, but still frees the seat", async () => {
    const { service, gateway, checkoutRepository } = setupCancel("canceled");

    await service.cancelMyPayment(actor, PAYMENT_ID);

    expect(gateway.cancelPaymentIntent).not.toHaveBeenCalled();
    expect(checkoutRepository.markCancelled).toHaveBeenCalled();
  });

  it("frees the seat of a payment that never got an intent, without calling Stripe", async () => {
    const { service, gateway, checkoutRepository } = setup();
    checkoutRepository.findOwnedDetails
      .mockResolvedValueOnce(details())
      .mockResolvedValueOnce(details({ status: "cancelled" }));

    await service.cancelMyPayment(actor, PAYMENT_ID);

    expect(gateway.retrievePaymentIntent).not.toHaveBeenCalled();
    expect(gateway.cancelPaymentIntent).not.toHaveBeenCalled();
    expect(checkoutRepository.cancelPendingRegistration).toHaveBeenCalled();
  });

  it("frees the seat when Stripe has no such intent any more", async () => {
    const { service, gateway, checkoutRepository } = setupCancel(null);

    await service.cancelMyPayment(actor, PAYMENT_ID);

    expect(gateway.cancelPaymentIntent).not.toHaveBeenCalled();
    expect(checkoutRepository.markCancelled).toHaveBeenCalled();
  });

  it("refuses with PAYMENT_ALREADY_PAID when the intent has already succeeded, changing nothing", async () => {
    const { service, checkoutRepository, gateway } = setupCancel("succeeded");

    await expect(
      service.cancelMyPayment(actor, PAYMENT_ID),
    ).rejects.toMatchObject({ status: 409, code: "PAYMENT_ALREADY_PAID" });
    expect(gateway.cancelPaymentIntent).not.toHaveBeenCalled();
    expect(checkoutRepository.transaction).not.toHaveBeenCalled();
  });

  it("refuses with PAYMENT_PROCESSING while the money is on its way, changing nothing", async () => {
    const { service, checkoutRepository, gateway } = setupCancel("processing");

    await expect(
      service.cancelMyPayment(actor, PAYMENT_ID),
    ).rejects.toMatchObject({ status: 409, code: "PAYMENT_PROCESSING" });
    expect(gateway.cancelPaymentIntent).not.toHaveBeenCalled();
    expect(checkoutRepository.transaction).not.toHaveBeenCalled();
  });

  it("changes nothing in the database when Stripe fails to cancel (503), so the seat stays held and the buyer can retry", async () => {
    const { service, gateway, checkoutRepository } = setupCancel(
      "requires_payment_method",
    );
    gateway.cancelPaymentIntent.mockRejectedValue(new Error("network down"));

    await expect(
      service.cancelMyPayment(actor, PAYMENT_ID),
    ).rejects.toMatchObject({ status: 503, code: "STRIPE_UNAVAILABLE" });
    expect(checkoutRepository.transaction).not.toHaveBeenCalled();
  });

  it("answers an already cancelled payment again, with no Stripe or database write", async () => {
    const { service, gateway, checkoutRepository } = setup();
    checkoutRepository.findOwnedDetails.mockResolvedValue(
      details({ status: "cancelled" }),
    );

    await expect(
      service.cancelMyPayment(actor, PAYMENT_ID),
    ).resolves.toMatchObject({ status: "cancelled" });
    expect(gateway.retrievePaymentIntent).not.toHaveBeenCalled();
    expect(checkoutRepository.transaction).not.toHaveBeenCalled();
  });

  it.each(["succeeded", "refunded"] as const)(
    "refuses a %s payment: that is a refund, not a cancel",
    async (status) => {
      const { service, checkoutRepository } = setup();
      checkoutRepository.findOwnedDetails.mockResolvedValue(
        details({
          status,
          paidAt: NOW,
          refundedAmount: status === "refunded" ? 155_000 : 0,
        }),
      );

      await expect(
        service.cancelMyPayment(actor, PAYMENT_ID),
      ).rejects.toMatchObject({ status: 409, code: "PAYMENT_ALREADY_PAID" });
      expect(checkoutRepository.transaction).not.toHaveBeenCalled();
    },
  );

  it("says PAYMENT_ALREADY_PAID when the webhook confirmed the payment while the cancel ran", async () => {
    const { service, checkoutRepository } = setup();
    checkoutRepository.findOwnedDetails
      .mockResolvedValueOnce(details())
      .mockResolvedValueOnce(details({ status: "succeeded", paidAt: NOW }));
    // Under the lock the payment is no longer pending: nothing is written.
    checkoutRepository.lockById.mockResolvedValue(
      payment({ status: "succeeded", paidAt: NOW }),
    );

    await expect(
      service.cancelMyPayment(actor, PAYMENT_ID),
    ).rejects.toMatchObject({ status: 409, code: "PAYMENT_ALREADY_PAID" });
    expect(checkoutRepository.markCancelled).not.toHaveBeenCalled();
    expect(checkoutRepository.cancelPendingRegistration).not.toHaveBeenCalled();
  });

  it("answers 404 for someone else's payment, calling nothing", async () => {
    const { service, checkoutRepository, gateway } = setup();
    checkoutRepository.findOwnedDetails.mockResolvedValue(null);

    await expect(
      service.cancelMyPayment(actor, PAYMENT_ID),
    ).rejects.toMatchObject({ status: 404 });
    expect(gateway.retrievePaymentIntent).not.toHaveBeenCalled();
    expect(checkoutRepository.transaction).not.toHaveBeenCalled();
  });
});

describe("syncMyPayment (ask Stripe when the webhook is late or lost)", () => {
  /** A payment that has its intent, still undecided here. */
  const withIntent = (overrides: Partial<Payment> = {}) =>
    details({ stripePaymentIntentId: "pi_1", ...overrides });
  const paidIntent = (overrides: Partial<PaymentIntentView> = {}) =>
    intent({ status: "succeeded", amountReceived: 155_000, ...overrides });

  it("applies a payment Stripe says succeeded, exactly as the webhook would, then answers how it stands", async () => {
    const { service, checkoutRepository, gateway, settlement } = setup();
    checkoutRepository.findOwnedDetails
      .mockResolvedValueOnce(withIntent())
      .mockResolvedValueOnce(
        details(
          { stripePaymentIntentId: "pi_1", status: "succeeded", paidAt: NOW },
          { registrationStatus: "registered" },
        ),
      );
    gateway.retrievePaymentIntent.mockResolvedValue(paidIntent());

    const dto = await service.syncMyPayment(actor, PAYMENT_ID);

    expect(gateway.retrievePaymentIntent).toHaveBeenCalledWith("pi_1");
    expect(settlement.settleSucceeded).toHaveBeenCalledTimes(1);
    expect(settlement.settleSucceeded).toHaveBeenCalledWith({
      intent: expect.objectContaining({ id: "pi_1", status: "succeeded" }),
      paymentId: PAYMENT_ID,
      source: { kind: "sync" },
    });
    expect(dto).toMatchObject({
      status: "succeeded",
      registrationStatus: "registered",
    });
    expect(() => paymentStatusResponseSchema.parse(dto)).not.toThrow();
  });

  it("reads the payment's owner first: someone else's payment is a 404 and Stripe is never asked", async () => {
    const { service, checkoutRepository, gateway, settlement } = setup();
    checkoutRepository.findOwnedDetails.mockResolvedValue(null);

    await expect(
      service.syncMyPayment(actor, PAYMENT_ID),
    ).rejects.toMatchObject({ status: 404 });
    expect(checkoutRepository.findOwnedDetails).toHaveBeenCalledWith(
      PAYMENT_ID,
      "user-1",
    );
    expect(gateway.retrievePaymentIntent).not.toHaveBeenCalled();
    expect(settlement.settleSucceeded).not.toHaveBeenCalled();
  });

  it.each(["succeeded", "refunded"] as const)(
    "answers a %s payment from our own database, without calling Stripe",
    async (status) => {
      const { service, checkoutRepository, gateway, settlement } = setup();
      checkoutRepository.findOwnedDetails.mockResolvedValue(
        withIntent({ status, paidAt: NOW }),
      );

      const dto = await service.syncMyPayment(actor, PAYMENT_ID);

      expect(dto.status).toBe(status);
      expect(gateway.retrievePaymentIntent).not.toHaveBeenCalled();
      expect(settlement.settleSucceeded).not.toHaveBeenCalled();
    },
  );

  it("does not call Stripe for a payment that never got an intent", async () => {
    const { service, gateway, settlement } = setup();

    const dto = await service.syncMyPayment(actor, PAYMENT_ID);

    expect(dto.status).toBe("pending");
    expect(gateway.retrievePaymentIntent).not.toHaveBeenCalled();
    expect(settlement.settleSucceeded).not.toHaveBeenCalled();
  });

  it.each([
    "requires_payment_method",
    "requires_action",
    "processing",
    "canceled",
  ] as const)(
    "changes nothing when Stripe says the intent is %s",
    async (status) => {
      const { service, checkoutRepository, gateway, settlement } = setup();
      checkoutRepository.findOwnedDetails.mockResolvedValue(withIntent());
      gateway.retrievePaymentIntent.mockResolvedValue(intent({ status }));

      const dto = await service.syncMyPayment(actor, PAYMENT_ID);

      expect(dto.status).toBe("pending");
      expect(settlement.settleSucceeded).not.toHaveBeenCalled();
    },
  );

  it("changes nothing when Stripe has no such intent any more", async () => {
    const { service, checkoutRepository, gateway, settlement } = setup();
    checkoutRepository.findOwnedDetails.mockResolvedValue(withIntent());
    gateway.retrievePaymentIntent.mockResolvedValue(null);

    const dto = await service.syncMyPayment(actor, PAYMENT_ID);

    expect(dto.status).toBe("pending");
    expect(settlement.settleSucceeded).not.toHaveBeenCalled();
  });

  it("also checks a payment the sweep cancelled: money may have arrived late on it", async () => {
    const { service, checkoutRepository, gateway, settlement } = setup();
    checkoutRepository.findOwnedDetails.mockResolvedValue(
      withIntent({ status: "cancelled" }),
    );
    gateway.retrievePaymentIntent.mockResolvedValue(paidIntent());

    await service.syncMyPayment(actor, PAYMENT_ID);

    expect(settlement.settleSucceeded).toHaveBeenCalledTimes(1);
  });

  it("never applies an intent that carries another payment's id", async () => {
    const { service, checkoutRepository, gateway, settlement } = setup();
    checkoutRepository.findOwnedDetails.mockResolvedValue(withIntent());
    gateway.retrievePaymentIntent.mockResolvedValue(
      paidIntent({ metadata: { paymentId: "another-payment" } }),
    );

    const dto = await service.syncMyPayment(actor, PAYMENT_ID);

    expect(dto.status).toBe("pending");
    expect(settlement.settleSucceeded).not.toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
  });

  it("answers 503 when Stripe cannot be reached, applying nothing and leaking nothing", async () => {
    const { service, checkoutRepository, gateway, settlement } = setup();
    checkoutRepository.findOwnedDetails.mockResolvedValue(withIntent());
    gateway.retrievePaymentIntent.mockRejectedValue(
      new Error("sk_test_secret network down"),
    );

    await expect(
      service.syncMyPayment(actor, PAYMENT_ID),
    ).rejects.toMatchObject({ status: 503, code: "STRIPE_UNAVAILABLE" });
    expect(settlement.settleSucceeded).not.toHaveBeenCalled();
  });

  it("answers 503 PAYMENT_SYNC_FAILED when applying the payment fails, never showing the cause", async () => {
    const { service, checkoutRepository, gateway, settlement } = setup();
    checkoutRepository.findOwnedDetails.mockResolvedValue(withIntent());
    gateway.retrievePaymentIntent.mockResolvedValue(paidIntent());
    settlement.settleSucceeded.mockRejectedValue(
      new Error("connection to db:5432 refused"),
    );

    const failure = service.syncMyPayment(actor, PAYMENT_ID);

    await expect(failure).rejects.toMatchObject({
      status: 503,
      code: "PAYMENT_SYNC_FAILED",
    });
    await expect(failure).rejects.not.toThrow(/5432/);
  });

  it("is safe to ask twice: the second answer comes from our database with no more work", async () => {
    const { service, checkoutRepository, gateway, settlement } = setup();
    const done = details(
      { stripePaymentIntentId: "pi_1", status: "succeeded", paidAt: NOW },
      { registrationStatus: "registered" },
    );
    checkoutRepository.findOwnedDetails
      .mockResolvedValueOnce(withIntent())
      .mockResolvedValue(done);
    gateway.retrievePaymentIntent.mockResolvedValue(paidIntent());

    await service.syncMyPayment(actor, PAYMENT_ID);
    await service.syncMyPayment(actor, PAYMENT_ID);

    expect(settlement.settleSucceeded).toHaveBeenCalledTimes(1);
    expect(gateway.retrievePaymentIntent).toHaveBeenCalledTimes(1);
  });
});
