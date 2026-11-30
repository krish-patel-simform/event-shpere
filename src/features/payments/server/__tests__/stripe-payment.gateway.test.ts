import Stripe from "stripe";
import {
  cancelPaymentIntent,
  createPaymentIntent,
  refundFullPayment,
  RefundRejectedError,
  refundTicketOnly,
  retrievePaymentIntent,
  retrieveRefund,
  verifyPaymentEvent,
} from "../stripe-payment.gateway";
import { stripe } from "../stripe.client";

jest.mock("server-only", () => ({}));
// The calls that reach the network are faked. The webhook signature check is the REAL Stripe code:
// it never touches the network, and a fake of it would prove nothing.
jest.mock("../stripe.client", () => {
  const actual = jest.requireActual("stripe");
  const RealStripe = actual.default ?? actual;
  return {
    stripe: {
      paymentIntents: {
        create: jest.fn(),
        retrieve: jest.fn(),
        cancel: jest.fn(),
      },
      refunds: { create: jest.fn(), retrieve: jest.fn() },
      webhooks: new RealStripe("sk_test_unit_test_key").webhooks,
    },
  };
});

const create = stripe.paymentIntents.create as unknown as jest.Mock;
const retrieve = stripe.paymentIntents.retrieve as unknown as jest.Mock;
const cancel = stripe.paymentIntents.cancel as unknown as jest.Mock;

/** A PaymentIntent as Stripe returns it (only the fields the gateway reads). */
const intent = (overrides: Record<string, unknown> = {}) => ({
  id: "pi_1",
  object: "payment_intent",
  status: "requires_payment_method",
  amount: 155000,
  amount_received: 0,
  currency: "inr",
  customer: "cus_1",
  application_fee_amount: 5000,
  transfer_data: { destination: "acct_1" },
  metadata: { payment_id: "pay_1" },
  client_secret: "pi_1_secret_abc",
  last_payment_error: null,
  ...overrides,
});

const input = {
  paymentId: "pay_1",
  userId: "user_1",
  eventId: "event_1",
  amount: 155000,
  currency: "INR",
  customerId: "cus_1",
  platformFeeAmount: 5000,
  destinationAccountId: "acct_1",
  idempotencyKey: "payment:pay_1",
};

beforeEach(() => jest.resetAllMocks());

describe("createPaymentIntent", () => {
  it("makes a destination charge: total from us, fee kept, rest to the organizer, cards only", async () => {
    create.mockResolvedValue(intent());

    const view = await createPaymentIntent(input);

    const [params, options] = create.mock.calls[0];
    expect(params).toEqual({
      amount: 155000,
      currency: "inr",
      customer: "cus_1",
      allowed_payment_method_types: ["card"],
      transfer_data: { destination: "acct_1" },
      application_fee_amount: 5000,
      metadata: {
        payment_id: "pay_1",
        user_id: "user_1",
        event_id: "event_1",
      },
    });
    // Stripe works the transfer out from the fee; no `on_behalf_of` (both accounts are in the US).
    expect(params.transfer_data).not.toHaveProperty("amount");
    expect(params).not.toHaveProperty("on_behalf_of");
    expect(options).toEqual({ idempotencyKey: "payment:pay_1" });
    expect(view).toMatchObject({
      id: "pi_1",
      amount: 155000,
      clientSecret: "pi_1_secret_abc",
      destinationAccountId: "acct_1",
      applicationFeeAmount: 5000,
    });
  });

  it("leaves application_fee_amount out when the fee is 0 (Stripe needs a positive value)", async () => {
    create.mockResolvedValue(intent({ application_fee_amount: null }));

    await createPaymentIntent({ ...input, platformFeeAmount: 0 });

    expect(create.mock.calls[0][0]).not.toHaveProperty(
      "application_fee_amount",
    );
  });
});

describe("retrievePaymentIntent", () => {
  it("returns a small view: ids only, and why the last attempt failed", async () => {
    retrieve.mockResolvedValue(
      intent({
        status: "requires_payment_method",
        customer: { id: "cus_9", object: "customer" },
        last_payment_error: {
          code: "card_declined",
          decline_code: "insufficient_funds",
          message: "Your card has insufficient funds.",
        },
      }),
    );

    const view = await retrievePaymentIntent("pi_1");

    expect(view).toMatchObject({
      id: "pi_1",
      customerId: "cus_9",
      lastError: { code: "card_declined", declineCode: "insufficient_funds" },
      metadata: { paymentId: "pay_1" },
    });
    // The raw message and every other Stripe field stay inside the gateway.
    expect(JSON.stringify(view)).not.toContain("insufficient funds.");
  });

  it("answers null when Stripe has no such PaymentIntent", async () => {
    retrieve.mockRejectedValue(
      new Stripe.errors.StripeInvalidRequestError({
        type: "invalid_request_error",
        code: "resource_missing",
        message: "No such payment_intent",
      }),
    );

    await expect(retrievePaymentIntent("pi_gone")).resolves.toBeNull();
  });

  it("does not hide any other Stripe failure", async () => {
    retrieve.mockRejectedValue(new Error("network down"));

    await expect(retrievePaymentIntent("pi_1")).rejects.toThrow("network down");
  });
});

describe("cancelPaymentIntent", () => {
  it("cancels with the reason and returns the view", async () => {
    cancel.mockResolvedValue(intent({ status: "canceled" }));

    const view = await cancelPaymentIntent("pi_1", "abandoned");

    expect(cancel).toHaveBeenCalledWith("pi_1", {
      cancellation_reason: "abandoned",
    });
    expect(view.status).toBe("canceled");
  });

  it("lets Stripe's refusal through (already succeeded, canceled or processing)", async () => {
    cancel.mockRejectedValue(new Error("payment_intent_unexpected_state"));

    await expect(cancelPaymentIntent("pi_1", "abandoned")).rejects.toThrow(
      "payment_intent_unexpected_state",
    );
  });
});

describe("refunds", () => {
  const refundCreate = stripe.refunds.create as unknown as jest.Mock;

  it("organizer cancel: a full refund that reverses the transfer and returns the fee", async () => {
    refundCreate.mockResolvedValue({ id: "re_1", status: "succeeded" });

    const view = await refundFullPayment({
      paymentIntentId: "pi_1",
      paymentId: "pay_1",
      hasPlatformFee: true,
      idempotencyKey: "refund:pay_1:organizer_cancel",
    });

    const [params, options] = refundCreate.mock.calls[0];
    expect(params).toEqual({
      payment_intent: "pi_1",
      reverse_transfer: true,
      refund_application_fee: true,
      metadata: { payment_id: "pay_1" },
    });
    // No amount: the whole charge is refunded, so Stripe reverses the whole transfer.
    expect(params).not.toHaveProperty("amount");
    expect(options).toEqual({
      idempotencyKey: "refund:pay_1:organizer_cancel",
    });
    expect(view).toEqual({ id: "re_1", status: "succeeded" });
  });

  it("throws RefundRejectedError, with only Stripe's code, when Stripe refuses the refund for good", async () => {
    refundCreate.mockRejectedValue(
      new Stripe.errors.StripeInvalidRequestError({
        type: "invalid_request_error",
        code: "charge_already_refunded",
        message: "Charge ch_1 has already been refunded.",
      }),
    );
    const input = {
      paymentIntentId: "pi_1",
      paymentId: "pay_1",
      amount: 150000,
      idempotencyKey: "k",
    };

    await expect(refundTicketOnly(input)).rejects.toMatchObject({
      name: "RefundRejectedError",
      code: "charge_already_refunded",
    });
    await expect(
      refundFullPayment({ ...input, hasPlatformFee: true }),
    ).rejects.toBeInstanceOf(RefundRejectedError);
    // The raw message stays inside Stripe's error.
    await expect(refundTicketOnly(input)).rejects.not.toThrow("ch_1");
  });

  it("lets any other Stripe failure through untouched, so the refund is tried again later", async () => {
    refundCreate.mockRejectedValue(new Error("network down"));

    await expect(
      refundTicketOnly({
        paymentIntentId: "pi_1",
        paymentId: "pay_1",
        amount: 100,
        idempotencyKey: "k",
      }),
    ).rejects.toThrow("network down");
  });

  it("sends no fee flag for a payment whose platform fee was 0", async () => {
    refundCreate.mockResolvedValue({ id: "re_2", status: "pending" });

    await refundFullPayment({
      paymentIntentId: "pi_2",
      paymentId: "pay_2",
      hasPlatformFee: false,
      idempotencyKey: "k",
    });

    expect(refundCreate.mock.calls[0][0]).not.toHaveProperty(
      "refund_application_fee",
    );
  });

  it("user cancel: one call for the ticket price only, fee not refunded", async () => {
    refundCreate.mockResolvedValue({ id: "re_3", status: "succeeded" });

    await refundTicketOnly({
      paymentIntentId: "pi_1",
      paymentId: "pay_1",
      amount: 150000,
      idempotencyKey: "refund:pay_1:user_cancel",
    });

    const [params, options] = refundCreate.mock.calls[0];
    expect(params).toEqual({
      payment_intent: "pi_1",
      amount: 150000,
      reverse_transfer: true,
      metadata: { payment_id: "pay_1" },
    });
    expect(params).not.toHaveProperty("refund_application_fee");
    expect(options).toEqual({ idempotencyKey: "refund:pay_1:user_cancel" });
  });
});

describe("retrieveRefund", () => {
  const refundRetrieve = stripe.refunds.retrieve as unknown as jest.Mock;

  it("returns a small view: id, status, amount and why it failed", async () => {
    refundRetrieve.mockResolvedValue({
      id: "re_1",
      object: "refund",
      status: "failed",
      amount: 150000,
      failure_reason: "lost_or_stolen_card",
      charge: "ch_1",
      payment_intent: "pi_1",
    });

    const view = await retrieveRefund("re_1");

    expect(view).toEqual({
      id: "re_1",
      status: "failed",
      amount: 150000,
      failureReason: "lost_or_stolen_card",
    });
  });

  it("answers null failureReason when there is none", async () => {
    refundRetrieve.mockResolvedValue({
      id: "re_2",
      status: "succeeded",
      amount: 100,
    });

    await expect(retrieveRefund("re_2")).resolves.toMatchObject({
      status: "succeeded",
      failureReason: null,
    });
  });

  it("answers null when Stripe has no such refund, and does not hide any other failure", async () => {
    refundRetrieve.mockRejectedValueOnce(
      new Stripe.errors.StripeInvalidRequestError({
        type: "invalid_request_error",
        code: "resource_missing",
        message: "No such refund",
      }),
    );
    await expect(retrieveRefund("re_gone")).resolves.toBeNull();

    refundRetrieve.mockRejectedValueOnce(new Error("network down"));
    await expect(retrieveRefund("re_1")).rejects.toThrow("network down");
  });
});

describe("verifyPaymentEvent (real Stripe signature check)", () => {
  const SECRET = "whsec_unit_test_secret";
  const sign = (payload: string, secret = SECRET) =>
    stripe.webhooks.generateTestHeaderString({ payload, secret });

  const event = (type: string, object: Record<string, unknown>) =>
    JSON.stringify({
      id: "evt_1",
      object: "event",
      type,
      livemode: false,
      created: 1_790_000_000,
      data: { object },
    });

  it("accepts a correctly signed payment event and returns the intent view", () => {
    const payload = event(
      "payment_intent.succeeded",
      intent({ status: "succeeded", amount_received: 155000 }),
    );

    const verified = verifyPaymentEvent(payload, sign(payload), SECRET);

    expect(verified).toMatchObject({
      id: "evt_1",
      type: "payment_intent.succeeded",
      paymentIntent: {
        id: "pi_1",
        status: "succeeded",
        amountReceived: 155000,
        metadata: { paymentId: "pay_1" },
      },
    });
  });

  it("gives no intent, charge or refund for an event that is about none of them", () => {
    const payload = event("charge.succeeded", { id: "ch_1", object: "charge" });

    expect(verifyPaymentEvent(payload, sign(payload), SECRET)).toEqual({
      id: "evt_1",
      type: "charge.succeeded",
      paymentIntent: null,
      charge: null,
      refund: null,
    });
  });

  it("charge.refunded: the PaymentIntent and the TOTAL refunded so far, nothing else", () => {
    const payload = event("charge.refunded", {
      id: "ch_1",
      object: "charge",
      payment_intent: "pi_1",
      amount: 155000,
      amount_refunded: 150000,
      billing_details: { email: "buyer@example.com" },
    });

    const verified = verifyPaymentEvent(payload, sign(payload), SECRET);

    expect(verified.charge).toEqual({
      paymentIntentId: "pi_1",
      amountRefunded: 150000,
    });
    expect(verified.paymentIntent).toBeNull();
    expect(JSON.stringify(verified)).not.toContain("buyer@example.com");
  });

  it("charge.refunded: reads the id of an expanded PaymentIntent, and null when there is none", () => {
    const expanded = event("charge.refunded", {
      id: "ch_1",
      object: "charge",
      payment_intent: { id: "pi_2", object: "payment_intent" },
      amount_refunded: 100,
    });
    const none = event("charge.refunded", {
      id: "ch_2",
      object: "charge",
      payment_intent: null,
      amount_refunded: 100,
    });

    expect(
      verifyPaymentEvent(expanded, sign(expanded), SECRET).charge
        ?.paymentIntentId,
    ).toBe("pi_2");
    expect(
      verifyPaymentEvent(none, sign(none), SECRET).charge?.paymentIntentId,
    ).toBeNull();
  });

  it("refund.failed: the refund id and why, nothing else", () => {
    const payload = event("refund.failed", {
      id: "re_1",
      object: "refund",
      status: "failed",
      failure_reason: "expired_or_canceled_card",
      amount: 150000,
    });

    expect(verifyPaymentEvent(payload, sign(payload), SECRET).refund).toEqual({
      id: "re_1",
      failureReason: "expired_or_canceled_card",
    });
  });

  it("rejects a body that was changed after it was signed", () => {
    const payload = event("payment_intent.succeeded", intent());
    const tampered = payload.replace("155000", "100");

    expect(() => verifyPaymentEvent(tampered, sign(payload), SECRET)).toThrow();
  });

  it("rejects a signature made with another secret, such as the Connect one", () => {
    const payload = event("payment_intent.succeeded", intent());

    expect(() =>
      verifyPaymentEvent(
        payload,
        sign(payload, "whsec_connect_secret"),
        SECRET,
      ),
    ).toThrow();
  });

  it("rejects a signature header that is garbage", () => {
    const payload = event("payment_intent.succeeded", intent());

    expect(() =>
      verifyPaymentEvent(payload, "not-a-signature", SECRET),
    ).toThrow();
  });
});
