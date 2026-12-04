import {
  revenueOverviewResponseSchema,
  revenueRangeQuerySchema,
} from "../revenue-overview.schemas";
import {
  revenueBalanceResponseSchema,
  revenuePayoutsQuerySchema,
  revenuePayoutsResponseSchema,
} from "../revenue-payouts.schemas";
import { revenueStripeSummaryResponseSchema } from "../revenue-stripe-summary.schemas";
import {
  revenueLedgerLineSchema,
  revenueTransactionsMetaSchema,
  revenueTransactionsQuerySchema,
} from "../revenue-transactions.schemas";

const range = { from: "2026-11-01", to: "2026-11-30" };

describe("revenueRangeQuerySchema", () => {
  it("accepts a range of whole days", () => {
    expect(revenueRangeQuerySchema.parse(range)).toEqual(range);
  });

  it.each([
    [{ from: "2026-11-30", to: "2026-11-01" }, "to"],
    [{ from: "2025-11-01", to: "2026-12-31" }, "to"],
    [{ from: "yesterday", to: "2026-11-01" }, "from"],
    [{ from: "2026-11-01" }, "to"],
  ])("refuses %j", (bad, path) => {
    const result = revenueRangeQuerySchema.safeParse(bad);
    expect(result.success).toBe(false);
    expect(result.error?.issues.some((issue) => issue.path[0] === path)).toBe(
      true,
    );
  });

  it("accepts exactly twelve months", () => {
    expect(
      revenueRangeQuerySchema.safeParse({
        from: "2026-01-01",
        to: "2026-12-31",
      }).success,
    ).toBe(true);
  });
});

describe("revenueTransactionsQuerySchema", () => {
  it("fills in the newest page of ten, every type, no cursor", () => {
    const parsed = revenueTransactionsQuerySchema.parse(range);
    expect(parsed).toMatchObject({ pageSize: 10, type: "all" });
    expect(parsed.after).toBeUndefined();
    expect(parsed.before).toBeUndefined();
  });

  it("reads numbers from the query string and accepts a ledger type and a cursor", () => {
    expect(
      revenueTransactionsQuerySchema.parse({
        ...range,
        pageSize: "25",
        type: "application_fee",
        after: "txn_3AAAAAA1",
      }),
    ).toMatchObject({
      pageSize: 25,
      type: "application_fee",
      after: "txn_3AAAAAA1",
    });
  });

  it.each([
    { type: "chargeback" },
    { type: "payment" },
    { pageSize: "30" },
    { after: "po_123456" },
    { before: "not-a-cursor" },
    { after: "txn_3AAAAAA1", before: "txn_3BBBBBB2" },
    { from: "2026-12-01" },
  ])("refuses %j", (bad) => {
    expect(
      revenueTransactionsQuerySchema.safeParse({ ...range, ...bad }).success,
    ).toBe(false);
  });

  it("ignores a search or an organizer: Stripe's ledger cannot answer them", () => {
    const parsed = revenueTransactionsQuerySchema.parse({
      ...range,
      search: "asha",
      organizer: "x",
    });
    expect(parsed).not.toHaveProperty("search");
    expect(parsed).not.toHaveProperty("organizer");
  });
});

describe("revenuePayoutsQuerySchema", () => {
  it("defaults to every status, the newest page of ten, no cursor", () => {
    const parsed = revenuePayoutsQuerySchema.parse(range);
    expect(parsed).toMatchObject({ status: "all", pageSize: 10 });
    expect(parsed.after).toBeUndefined();
    expect(parsed.before).toBeUndefined();
    expect(parsed).not.toHaveProperty("page");
  });

  it("accepts a status (in_transit too), a page size and a payout cursor", () => {
    expect(
      revenuePayoutsQuerySchema.parse({
        ...range,
        status: "in_transit",
        pageSize: "25",
        after: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
      }),
    ).toMatchObject({
      status: "in_transit",
      pageSize: 25,
      after: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
    });
  });

  it.each([
    { status: "exploded" },
    { pageSize: "5" },
    { from: "2026-12-01" },
    { after: "txn_1Ui8aTC9BiGAPoUm8" },
    { before: "not-a-cursor" },
    {
      after: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
      before: "po_2Ui8aTC9BiGAPoUm8POdXMsH",
    },
  ])("refuses %j", (bad) => {
    expect(
      revenuePayoutsQuerySchema.safeParse({ ...range, ...bad }).success,
    ).toBe(false);
  });
});

describe("response schemas", () => {
  const payout = {
    id: "po_1Ui8aTC9BiGAPoUm8POdXMsH",
    sentAt: "2026-12-02T08:08:25.000Z",
    arrivesAt: null,
    amountCents: 100,
    bankLabel: "STRIPE TEST BANK ••0009",
    status: "failed" as const,
  };

  it("accepts a failed payout with no arrival, and refuses an unknown status", () => {
    expect(revenuePayoutsResponseSchema.safeParse([payout]).success).toBe(true);
    expect(
      revenuePayoutsResponseSchema.safeParse([
        { ...payout, status: "exploded" },
      ]).success,
    ).toBe(false);
  });

  it("does not let an extra Stripe field through to the browser", () => {
    const parsed = revenuePayoutsResponseSchema.parse([
      { ...payout, failureCode: "account_closed", destination: "ba_123" },
    ]);
    expect(parsed[0]).not.toHaveProperty("failureCode");
    expect(parsed[0]).not.toHaveProperty("destination");
  });

  it("accepts a balance below zero (the platform can owe) but never makes one up", () => {
    expect(
      revenueBalanceResponseSchema.safeParse({
        stripe: "ok",
        balances: {
          availableCents: 321,
          pendingCents: -117,
          inTransitCents: 0,
          inTransitArrivesAt: null,
        },
        failedPayout: null,
        scheduleLabel: "Daily",
        schedule: { interval: "daily", weeklyDay: null, monthlyDay: null },
        asOf: "2026-12-02T09:56:05.878Z",
      }).success,
    ).toBe(true);
    // Stripe not answering: no balances at all, and no interval.
    expect(
      revenueBalanceResponseSchema.safeParse({
        stripe: "unavailable",
        balances: null,
        failedPayout: null,
        scheduleLabel: null,
        schedule: null,
        asOf: "2026-12-02T09:56:05.878Z",
      }).success,
    ).toBe(true);
  });

  it("requires the payout interval to be words or null, never missing or a number", () => {
    const base = {
      stripe: "ok",
      balances: null,
      failedPayout: null,
      schedule: null,
      asOf: "2026-12-02T09:56:05.878Z",
    };
    expect(revenueBalanceResponseSchema.safeParse(base).success).toBe(false);
    expect(
      revenueBalanceResponseSchema.safeParse({ ...base, scheduleLabel: 7 })
        .success,
    ).toBe(false);
    expect(
      revenueBalanceResponseSchema.safeParse({
        ...base,
        scheduleLabel: "Weekly on Fridays",
      }).success,
    ).toBe(true);
  });

  const line = {
    id: "txn_3AAAAAA1",
    type: "charge",
    amountCents: 10_000,
    stripeCostCents: 59,
    netCents: 9_941,
    status: "available" as const,
    availableOn: "2026-11-30T10:27:46.000Z",
    createdAt: "2026-11-30T10:27:46.000Z",
  };

  it("accepts a ledger line, money out as a negative amount, and a type Stripe adds later", () => {
    expect(revenueLedgerLineSchema.safeParse(line).success).toBe(true);
    expect(
      revenueLedgerLineSchema.safeParse({
        ...line,
        type: "transfer",
        amountCents: -10_000,
        stripeCostCents: 0,
        netCents: -10_000,
      }).success,
    ).toBe(true);
    expect(
      revenueLedgerLineSchema.safeParse({ ...line, type: "payout_failure" })
        .success,
    ).toBe(true);
  });

  it("refuses a ledger line whose id is not a balance transaction, or with a negative Stripe cost", () => {
    expect(
      revenueLedgerLineSchema.safeParse({ ...line, id: "ch_3AAAAAA1" }).success,
    ).toBe(false);
    expect(
      revenueLedgerLineSchema.safeParse({ ...line, stripeCostCents: -1 })
        .success,
    ).toBe(false);
  });

  it("does not let an extra Stripe field through to the browser", () => {
    const parsed = revenueLedgerLineSchema.parse({
      ...line,
      source: "ch_3AAAAAA1",
      description: "something",
    });
    expect(parsed).not.toHaveProperty("source");
    expect(parsed).not.toHaveProperty("description");
  });

  it("accepts the cursors of a page, null on an empty one", () => {
    const meta = {
      pageSize: 10,
      hasNext: true,
      hasPrevious: false,
      nextCursor: "txn_3AAAAAA1",
      previousCursor: "txn_3AAAAAA1",
    };
    expect(revenueTransactionsMetaSchema.safeParse(meta).success).toBe(true);
    expect(
      revenueTransactionsMetaSchema.safeParse({
        ...meta,
        hasNext: false,
        nextCursor: null,
        previousCursor: null,
      }).success,
    ).toBe(true);
    expect(
      revenueTransactionsMetaSchema.safeParse({ ...meta, nextCursor: "oops" })
        .success,
    ).toBe(false);
  });

  it("accepts Stripe's summary, and one with no figures when Stripe is down or the range too large", () => {
    const figures = {
      paymentCount: 10,
      refundCount: 4,
      feesCollectedCents: 1_578,
      feesReturnedCents: 54,
      stripeCostCents: 1_319,
      netCents: 205,
    };
    const asOf = "2026-12-02T09:56:05.878Z";
    expect(
      revenueStripeSummaryResponseSchema.safeParse({
        stripe: "ok",
        figures,
        asOf,
      }).success,
    ).toBe(true);
    // A net below zero is real (costs above fees) and is shown as it is.
    expect(
      revenueStripeSummaryResponseSchema.safeParse({
        stripe: "ok",
        figures: { ...figures, netCents: -50 },
        asOf,
      }).success,
    ).toBe(true);
    for (const stripe of ["unavailable", "too_large"]) {
      expect(
        revenueStripeSummaryResponseSchema.safeParse({
          stripe,
          figures: null,
          asOf,
        }).success,
      ).toBe(true);
    }
    expect(
      revenueStripeSummaryResponseSchema.safeParse({
        stripe: "exploded",
        figures: null,
        asOf,
      }).success,
    ).toBe(false);
  });

  it("accepts an overview with only what our records count: no fees, no Stripe cost, no net, no transaction count", () => {
    const overview = {
      fee: { currentCents: 500, scheduled: null },
      breakdown: { paymentCount: 3, refundCount: 1 },
      feeChange: null,
      volumeCents: 50_500,
      days: [{ date: "2026-11-30", count: 1, feesCents: 500 }],
      groupBy: "day",
      topOrganizers: [],
    };
    const parsed = revenueOverviewResponseSchema.parse({
      ...overview,
      transactionCount: 4,
    });
    expect(parsed).toEqual(overview);
    expect(parsed).not.toHaveProperty("transactionCount");
  });
});
