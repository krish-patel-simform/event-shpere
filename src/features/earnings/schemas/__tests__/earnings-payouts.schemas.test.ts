import {
  earningsPayoutDetailResponseSchema,
  earningsPayoutsQuerySchema,
  earningsPayoutsResponseSchema,
  earningsPayoutsSummaryQuerySchema,
  payoutIdParam,
} from "../earnings-payouts.schemas";

const row = {
  id: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
  sentAt: "2026-12-02T08:08:25.000Z",
  arrivesAt: "2026-12-02T00:00:00.000Z",
  amountCents: 100,
  bankLabel: "STRIPE TEST BANK ••0009",
  status: "paid" as const,
  failureMessage: null,
};

describe("earningsPayoutsQuerySchema", () => {
  it("defaults to every status, all time, 10 per page and no cursor", () => {
    expect(earningsPayoutsQuerySchema.parse({})).toEqual({
      status: "all",
      period: "all_time",
      pageSize: 10,
    });
  });

  it("reads the page size from the query string, and a cursor of either direction", () => {
    expect(
      earningsPayoutsQuerySchema.parse({
        pageSize: "25",
        status: "failed",
        after: row.id,
      }),
    ).toMatchObject({ pageSize: 25, status: "failed", after: row.id });
    expect(earningsPayoutsQuerySchema.parse({ before: row.id })).toMatchObject({
      before: row.id,
    });
  });

  it.each([
    { status: "refunded" },
    { period: "custom" },
    { pageSize: "30" },
    { after: "not-a-cursor" },
    { before: "txn_1Payment01" },
    {
      after: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
      before: "po_1Ui8aTC9BiGAPoUm8POdXMsA",
    },
  ])("refuses %j", (bad) => {
    expect(earningsPayoutsQuerySchema.safeParse(bad).success).toBe(false);
  });
});

describe("earningsPayoutsSummaryQuerySchema", () => {
  it("defaults to the last 30 days and refuses a period it cannot answer", () => {
    expect(earningsPayoutsSummaryQuerySchema.parse({}).period).toBe("30_days");
    expect(
      earningsPayoutsSummaryQuerySchema.safeParse({ period: "custom" }).success,
    ).toBe(false);
  });
});

describe("payoutIdParam", () => {
  it("accepts a Stripe payout id", () => {
    expect(payoutIdParam.safeParse({ payoutId: row.id }).success).toBe(true);
  });

  it.each([
    "",
    "acct_1Ufbm6C9BiGAPoUm",
    "po_",
    "po_short",
    "../etc/passwd",
    "po_abc def ghi",
  ])("refuses %j", (payoutId) => {
    expect(payoutIdParam.safeParse({ payoutId }).success).toBe(false);
  });
});

describe("payout response schemas", () => {
  it("accepts a row, and a failed one with our words and no arrival", () => {
    expect(earningsPayoutsResponseSchema.safeParse([row]).success).toBe(true);
    expect(
      earningsPayoutsResponseSchema.safeParse([
        {
          ...row,
          status: "failed",
          arrivesAt: null,
          failureMessage: "The bank account is closed.",
        },
      ]).success,
    ).toBe(true);
  });

  it("refuses a status we do not know, and money that is not whole cents", () => {
    expect(
      earningsPayoutsResponseSchema.safeParse([{ ...row, status: "exploded" }])
        .success,
    ).toBe(false);
    expect(
      earningsPayoutsResponseSchema.safeParse([{ ...row, amountCents: 1.5 }])
        .success,
    ).toBe(false);
  });

  it("does not let an extra Stripe field through to the browser", () => {
    const parsed = earningsPayoutsResponseSchema.parse([
      { ...row, failureCode: "invalid_account_number", destination: "ba_123" },
    ]);
    expect(parsed[0]).not.toHaveProperty("failureCode");
    expect(parsed[0]).not.toHaveProperty("destination");
  });

  it("accepts a payout detail", () => {
    expect(
      earningsPayoutDetailResponseSchema.safeParse({
        payout: row,
        createdAt: row.sentAt,
      }).success,
    ).toBe(true);
  });
});
