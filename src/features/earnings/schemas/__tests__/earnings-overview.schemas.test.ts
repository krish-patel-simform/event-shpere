import {
  earningsOverviewQuerySchema,
  earningsOverviewResponseSchema,
} from "../earnings-overview.schemas";

describe("earningsOverviewQuerySchema", () => {
  it("defaults to the last 30 days", () => {
    expect(earningsOverviewQuerySchema.parse({})).toEqual({
      period: "30_days",
    });
  });

  it.each(["7_days", "30_days", "90_days", "this_year", "all_time"])(
    "accepts %s",
    (period) => {
      expect(earningsOverviewQuerySchema.parse({ period }).period).toBe(period);
    },
  );

  it("refuses a period it cannot answer (custom has no dates yet)", () => {
    expect(
      earningsOverviewQuerySchema.safeParse({ period: "custom" }).success,
    ).toBe(false);
    expect(
      earningsOverviewQuerySchema.safeParse({ period: "5_years" }).success,
    ).toBe(false);
  });
});

describe("earningsOverviewResponseSchema", () => {
  const valid = {
    summary: {
      salesCents: 100,
      paymentCount: 1,
      refundedCents: 0,
      refundCount: 0,
    },
    days: [{ date: "2026-12-01", count: 1, amountCents: -50 }],
    events: [],
    transactionCount: 1,
  };

  it("accepts a day below zero (refunds are bigger than sales)", () => {
    expect(earningsOverviewResponseSchema.safeParse(valid).success).toBe(true);
  });

  it("refuses money that is not whole cents", () => {
    const bad = { ...valid, summary: { ...valid.summary, salesCents: 10.5 } };
    expect(earningsOverviewResponseSchema.safeParse(bad).success).toBe(false);
  });

  it("refuses a day that is not a calendar date", () => {
    const bad = {
      ...valid,
      days: [{ date: "yesterday", count: 0, amountCents: 0 }],
    };
    expect(earningsOverviewResponseSchema.safeParse(bad).success).toBe(false);
  });
});
