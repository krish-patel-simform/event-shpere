import { NotFoundError } from "../../../../core/http/errors";
import type { Payment, Refund } from "../../../../db/schemas";
import { splitRefund } from "../../utils/refund-split";
import type {
  HistoryLine,
  PaymentWithItem,
} from "../payment-history.repository";
import {
  createPaymentHistoryService,
  toLineDto,
  type PaymentHistoryServiceDeps,
} from "../payment-history.service";

const USER = { id: "11111111-1111-4111-8111-111111111111" };
const NOW = new Date("2026-12-01T06:00:00.000Z");

const PAYMENT_ID = "22222222-2222-4222-8222-222222222222";
const REFUND_ID = "33333333-3333-4333-8333-333333333333";

const payment = (over: Partial<Payment> = {}): Payment => ({
  id: PAYMENT_ID,
  userId: USER.id,
  organizerId: "44444444-4444-4444-8444-444444444444",
  kind: "event_ticket",
  eventRegistrationId: "55555555-5555-4555-8555-555555555555",
  sessionRegistrationId: null,
  itemAmount: 99_900,
  platformFeeSettingId: "66666666-6666-4666-8666-666666666666",
  platformFeeAmount: 5_000,
  totalAmount: 104_900,
  currency: "USD",
  stripePaymentIntentId: "pi_secret_value",
  status: "succeeded",
  failureReason: null,
  refundedAmount: 0,
  expiresAt: new Date("2026-11-10T13:00:00.000Z"),
  paidAt: new Date("2026-11-10T12:52:00.000Z"),
  createdAt: new Date("2026-11-10T12:40:00.000Z"),
  updatedAt: new Date("2026-11-10T12:52:00.000Z"),
  ...over,
});

const refund = (over: Partial<Refund> = {}): Refund => ({
  id: REFUND_ID,
  paymentId: PAYMENT_ID,
  amount: 99_900,
  reason: "user_cancelled",
  status: "succeeded",
  stripeRefundId: "re_secret_value",
  failureReason: null,
  refundedAt: new Date("2026-11-12T10:00:00.000Z"),
  createdAt: new Date("2026-11-12T09:00:00.000Z"),
  updatedAt: new Date("2026-11-12T10:00:00.000Z"),
  ...over,
});

const withItem = (over: Partial<Payment> = {}): PaymentWithItem => ({
  payment: payment(over),
  title: "Cloud Native Day Bengaluru",
  eventTitle: null,
  organizerName: "Cloud Native Community",
  buyerFirstName: "Rahul",
  buyerLastName: "Sharma",
  buyerEmail: "rahul.sharma@example.com",
});

function makeService(
  over: Partial<PaymentHistoryServiceDeps["repository"]> = {},
) {
  const repository: PaymentHistoryServiceDeps["repository"] = {
    listLines: jest.fn().mockResolvedValue({ lines: [], total: 0 }),
    summarize: jest.fn().mockResolvedValue({
      paidAmount: 0,
      paymentCount: 0,
      refundedAmount: 0,
      refundCount: 0,
      refundInProgressAmount: 0,
      refundInProgressCount: 0,
      failedAttemptCount: 0,
    }),
    listWaitingHolds: jest.fn().mockResolvedValue([]),
    findPaymentWithItem: jest.fn().mockResolvedValue(null),
    findConfirmedRefund: jest.fn().mockResolvedValue(null),
    listRefundsOfPayment: jest.fn().mockResolvedValue([]),
    ...over,
  };
  const gateway: PaymentHistoryServiceDeps["gateway"] = {
    retrieveCardOfPaymentIntent: jest
      .fn()
      .mockResolvedValue({ brand: "visa", last4: "4242" }),
  };
  const service = createPaymentHistoryService({
    repository,
    gateway,
    now: () => NOW,
  });
  return { service, repository, gateway };
}

const query = {
  page: 1,
  pageSize: 10,
  activity: "all",
  status: "all",
  item: "all",
  period: "12_months",
} as const;

describe("toLineDto", () => {
  it("turns dates into ISO text and leaves no Stripe or user id", () => {
    const line: HistoryLine = {
      id: PAYMENT_ID,
      kind: "payment",
      occurredAt: new Date("2026-11-10T12:52:00.000Z"),
      title: "Cloud Native Day Bengaluru",
      itemKind: "event_ticket",
      eventTitle: null,
      status: "partially_refunded",
      amount: 104_900,
      priceAmount: 99_900,
      feeAmount: 5_000,
      refundReason: null,
      refundedAmount: 20_000,
      refundedAt: new Date("2026-11-12T10:00:00.000Z"),
      pendingRefundAmount: null,
      failureReason: null,
    };
    const dto = toLineDto(line);
    expect(dto.occurredAt).toBe("2026-11-10T12:52:00.000Z");
    expect(dto.refundedAt).toBe("2026-11-12T10:00:00.000Z");
    expect(Object.keys(dto)).not.toContain("userId");
  });
});

describe("splitRefund", () => {
  it("returns the price only when the fee is kept", () => {
    expect(splitRefund(99_900, 99_900, 5_000)).toEqual({
      priceRefunded: 99_900,
      feeReturned: 0,
    });
  });

  it("returns price and fee for a full refund", () => {
    expect(splitRefund(104_900, 99_900, 5_000)).toEqual({
      priceRefunded: 99_900,
      feeReturned: 5_000,
    });
  });

  it("treats a partial refund below the price as price", () => {
    expect(splitRefund(20_000, 99_900, 5_000)).toEqual({
      priceRefunded: 20_000,
      feeReturned: 0,
    });
  });
});

describe("listMyHistory", () => {
  it("asks for the caller's own lines only, at the same moment for all three reads", async () => {
    const { service, repository } = makeService();

    await service.listMyHistory(USER, query);

    expect(repository.listLines).toHaveBeenCalledWith(USER.id, query, NOW);
    expect(repository.summarize).toHaveBeenCalledWith(USER.id, NOW);
    expect(repository.listWaitingHolds).toHaveBeenCalledWith(USER.id, NOW);
  });

  it("answers the page, the total, the figures and the waiting payments", async () => {
    const { service } = makeService({
      listWaitingHolds: jest.fn().mockResolvedValue([
        {
          paymentId: PAYMENT_ID,
          title: "DevFest Gujarat 2027",
          eventSlug: "devfest-gujarat-2027",
          holdEndsAt: new Date("2026-12-01T09:04:00.000Z"),
        },
      ]),
      listLines: jest.fn().mockResolvedValue({ lines: [], total: 14 }),
    });

    const { items, meta } = await service.listMyHistory(USER, {
      ...query,
      page: 2,
    });

    expect(items).toEqual([]);
    expect(meta).toMatchObject({ page: 2, pageSize: 10, total: 14 });
    expect(meta.waiting).toEqual([
      {
        paymentId: PAYMENT_ID,
        title: "DevFest Gujarat 2027",
        eventSlug: "devfest-gujarat-2027",
        holdEndsAt: "2026-12-01T09:04:00.000Z",
      },
    ]);
  });
});

describe("getMyReceipt: a payment", () => {
  it("builds the receipt, with the card read from the payment's PaymentIntent", async () => {
    const { service, repository, gateway } = makeService({
      findPaymentWithItem: jest.fn().mockResolvedValue(withItem()),
    });

    const receipt = await service.getMyReceipt(USER, PAYMENT_ID);

    expect(repository.findPaymentWithItem).toHaveBeenCalledWith(
      PAYMENT_ID,
      USER.id,
    );
    expect(gateway.retrieveCardOfPaymentIntent).toHaveBeenCalledWith(
      "pi_secret_value",
    );
    expect(receipt).toMatchObject({
      kind: "payment",
      id: PAYMENT_ID,
      status: "paid",
      billedToName: "Rahul Sharma",
      card: { brand: "visa", last4: "4242" },
      priceAmount: 99_900,
      feeAmount: 5_000,
      totalAmount: 104_900,
      refunds: [],
    });
  });

  it("never carries a Stripe id", async () => {
    const { service } = makeService({
      findPaymentWithItem: jest.fn().mockResolvedValue(withItem()),
    });

    const text = JSON.stringify(await service.getMyReceipt(USER, PAYMENT_ID));

    expect(text).not.toContain("pi_secret_value");
    expect(text).not.toMatch(/\b(pi|re)_/);
  });

  it("lists the refunds that landed and the one on its way", async () => {
    const { service } = makeService({
      findPaymentWithItem: jest
        .fn()
        .mockResolvedValue(
          withItem({ status: "partially_refunded", refundedAmount: 20_000 }),
        ),
      listRefundsOfPayment: jest.fn().mockResolvedValue([
        refund({ amount: 20_000 }),
        refund({
          id: "77777777-7777-4777-8777-777777777777",
          status: "pending",
          amount: 5_000,
          refundedAt: null,
        }),
      ]),
    });

    const receipt = await service.getMyReceipt(USER, PAYMENT_ID);

    expect(receipt).toMatchObject({
      status: "partially_refunded",
      refunds: [
        {
          id: REFUND_ID,
          amount: 20_000,
          status: "succeeded",
          // The time the money went back.
          at: "2026-11-12T10:00:00.000Z",
          includesFee: false,
        },
        {
          id: "77777777-7777-4777-8777-777777777777",
          amount: 5_000,
          status: "pending",
          // A refund that is not confirmed yet shows when it was asked for.
          at: "2026-11-12T09:00:00.000Z",
          includesFee: false,
        },
      ],
    });
  });

  it("says a full refund included the platform fee", async () => {
    const { service } = makeService({
      findPaymentWithItem: jest
        .fn()
        .mockResolvedValue(
          withItem({ status: "refunded", refundedAmount: 104_900 }),
        ),
      listRefundsOfPayment: jest
        .fn()
        .mockResolvedValue([refund({ amount: 104_900 })]),
    });

    expect(await service.getMyReceipt(USER, PAYMENT_ID)).toMatchObject({
      status: "refunded",
      refunds: [{ amount: 104_900, includesFee: true }],
    });
  });

  it("still answers, without a card, when Stripe cannot be asked", async () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => {});
    const { service, gateway } = makeService({
      findPaymentWithItem: jest.fn().mockResolvedValue(withItem()),
    });
    jest
      .mocked(gateway.retrieveCardOfPaymentIntent)
      .mockRejectedValue(new Error("stripe is down"));

    const receipt = await service.getMyReceipt(USER, PAYMENT_ID);

    expect(receipt).toMatchObject({ kind: "payment", card: null });
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it("does not ask Stripe for a payment with no PaymentIntent", async () => {
    const { service, gateway } = makeService({
      findPaymentWithItem: jest
        .fn()
        .mockResolvedValue(withItem({ stripePaymentIntentId: null })),
    });

    const receipt = await service.getMyReceipt(USER, PAYMENT_ID);

    expect(receipt).toMatchObject({ card: null });
    expect(gateway.retrieveCardOfPaymentIntent).not.toHaveBeenCalled();
  });

  it.each(["pending", "cancelled"] as const)(
    "answers 404 for a %s payment: nothing was charged, so there is no receipt",
    async (status) => {
      const { service } = makeService({
        findPaymentWithItem: jest
          .fn()
          .mockResolvedValue(withItem({ status, paidAt: null })),
      });

      await expect(service.getMyReceipt(USER, PAYMENT_ID)).rejects.toThrow(
        NotFoundError,
      );
    },
  );
});

describe("getMyReceipt: a refund", () => {
  const confirmed = () => ({
    refund: refund({ amount: 104_900, reason: "organizer_cancelled" }),
    payment: payment({ status: "refunded", refundedAmount: 104_900 }),
  });

  it("builds the refund receipt: price and fee back when the organiser cancelled", async () => {
    const { service, repository } = makeService({
      findConfirmedRefund: jest.fn().mockResolvedValue(confirmed()),
      findPaymentWithItem: jest
        .fn()
        .mockImplementation(async (id: string) =>
          id === PAYMENT_ID ? withItem({ status: "refunded" }) : null,
        ),
    });

    const receipt = await service.getMyReceipt(USER, REFUND_ID);

    // A refund id is not a payment id, so the payment lookup misses first, then the refund hits.
    expect(repository.findPaymentWithItem).toHaveBeenCalledWith(
      REFUND_ID,
      USER.id,
    );
    expect(repository.findConfirmedRefund).toHaveBeenCalledWith(
      REFUND_ID,
      USER.id,
    );
    expect(receipt).toMatchObject({
      kind: "refund",
      id: REFUND_ID,
      reason: "organizer_cancelled",
      originalPaymentId: PAYMENT_ID,
      originalPriceAmount: 99_900,
      originalFeeAmount: 5_000,
      originalTotalAmount: 104_900,
      priceRefundedAmount: 99_900,
      feeReturnedAmount: 5_000,
      totalRefundedAmount: 104_900,
      card: { brand: "visa", last4: "4242" },
    });
  });

  it("keeps the fee when the buyer cancelled", async () => {
    const { service } = makeService({
      findConfirmedRefund: jest.fn().mockResolvedValue({
        refund: refund({ amount: 99_900 }),
        payment: payment({ status: "succeeded" }),
      }),
      findPaymentWithItem: jest
        .fn()
        .mockImplementation(async (id: string) =>
          id === PAYMENT_ID ? withItem() : null,
        ),
    });

    expect(await service.getMyReceipt(USER, REFUND_ID)).toMatchObject({
      priceRefundedAmount: 99_900,
      feeReturnedAmount: 0,
    });
  });

  it("answers 404 for an id that is neither the buyer's payment nor a confirmed refund", async () => {
    const { service } = makeService();

    await expect(service.getMyReceipt(USER, "nope")).rejects.toThrow(
      NotFoundError,
    );
  });
});
