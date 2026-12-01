import {
  failedLine,
  meta,
  paymentLine,
  paymentReceipt,
  refundLine,
  receiptRefund,
  refundReceipt,
  uuid,
} from "../../__fixtures__/payment-history";
import {
  paymentHistoryMetaSchema,
  paymentHistoryQuerySchema,
  paymentHistoryResponseSchema,
} from "../payment-history.schemas";
import { receiptIdParam, receiptResponseSchema } from "../receipt.schemas";

describe("paymentHistoryQuerySchema", () => {
  it("fills every default", () => {
    expect(paymentHistoryQuerySchema.parse({})).toEqual({
      page: 1,
      pageSize: 10,
      activity: "all",
      status: "all",
      item: "all",
      period: "12_months",
    });
  });

  it("reads numbers sent as text and trims the search", () => {
    expect(
      paymentHistoryQuerySchema.parse({
        page: "2",
        pageSize: "25",
        search: "  hack ",
      }),
    ).toMatchObject({ page: 2, pageSize: 25, search: "hack" });
  });

  it.each([
    { page: "0" },
    { pageSize: "7" },
    { pageSize: "100" },
    { status: "nope" },
    { activity: "everything" },
    { item: "ticket" },
    { period: "forever" },
    { from: "10 Nov" },
    { search: "x".repeat(101) },
    { period: "custom", from: "2026-11-30", to: "2026-11-01" },
  ])("refuses %j", (query) => {
    expect(paymentHistoryQuerySchema.safeParse(query).success).toBe(false);
  });

  it("accepts a custom range in either order of being open", () => {
    expect(
      paymentHistoryQuerySchema.safeParse({
        period: "custom",
        from: "2026-11-01",
      }).success,
    ).toBe(true);
    expect(
      paymentHistoryQuerySchema.safeParse({
        period: "custom",
        from: "2026-11-01",
        to: "2026-11-01",
      }).success,
    ).toBe(true);
  });
});

describe("history response", () => {
  it("accepts every kind of line", () => {
    expect(
      paymentHistoryResponseSchema.safeParse([
        paymentLine(),
        refundLine(),
        failedLine(),
        paymentLine({ status: "partially_refunded", refundedAmount: 20_000 }),
      ]).success,
    ).toBe(true);
  });

  it("refuses a line with an id that is not a uuid, or an unknown status", () => {
    expect(
      paymentHistoryResponseSchema.safeParse([paymentLine({ id: "pi_123" })])
        .success,
    ).toBe(false);
    expect(
      paymentHistoryResponseSchema.safeParse([
        // @ts-expect-error: an unknown status on purpose
        paymentLine({ status: "pending" }),
      ]).success,
    ).toBe(false);
  });

  it("accepts the meta, with waiting payments", () => {
    expect(
      paymentHistoryMetaSchema.safeParse(
        meta({
          waiting: [
            {
              paymentId: paymentLine().id,
              title: "DevFest Gujarat 2027",
              eventSlug: "devfest-gujarat-2027",
              holdEndsAt: "2026-12-01T09:04:00.000Z",
            },
          ],
        }),
      ).success,
    ).toBe(true);
  });
});

describe("receipts", () => {
  it("accepts a payment receipt, with and without a card", () => {
    expect(receiptResponseSchema.safeParse(paymentReceipt()).success).toBe(
      true,
    );
    expect(
      receiptResponseSchema.safeParse(paymentReceipt({ card: null })).success,
    ).toBe(true);
  });

  it("accepts a payment receipt with refunds that went back and ones on their way", () => {
    expect(
      receiptResponseSchema.safeParse(
        paymentReceipt({
          refunds: [
            receiptRefund(),
            receiptRefund({ id: uuid(212), status: "pending" }),
          ],
        }),
      ).success,
    ).toBe(true);
  });

  it("refuses a refund that is neither succeeded nor pending (a failed one is not listed)", () => {
    expect(
      receiptResponseSchema.safeParse(
        paymentReceipt({
          // @ts-expect-error: an unknown refund status on purpose
          refunds: [receiptRefund({ status: "failed" })],
        }),
      ).success,
    ).toBe(false);
  });

  it("accepts a refund receipt", () => {
    expect(receiptResponseSchema.safeParse(refundReceipt()).success).toBe(true);
  });

  it("refuses a card that is more than a brand and four digits", () => {
    expect(
      receiptResponseSchema.safeParse(
        paymentReceipt({ card: { brand: "visa", last4: "4242 4242" } }),
      ).success,
    ).toBe(false);
  });

  it("only accepts a uuid as the receipt number", () => {
    expect(receiptIdParam.safeParse({ id: paymentLine().id }).success).toBe(
      true,
    );
    expect(receiptIdParam.safeParse({ id: "RCT-2026-001482" }).success).toBe(
      false,
    );
  });
});
