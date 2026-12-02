import {
  revenueFor,
  sampleBalances,
  sampleRevenueOverview,
  sampleRevenuePayouts,
  sampleRevenueTransactions,
  SAMPLE_FEE_CENTS,
  type RevenueScenario,
} from "../revenue.sample";

const payments = sampleRevenueTransactions.filter(
  (row) => row.kind === "payment",
);
const refunds = sampleRevenueTransactions.filter(
  (row) => row.kind === "refund",
);

describe("the 133 lines", () => {
  it("are 128 payments and 5 refunds, newest first", () => {
    expect(sampleRevenueTransactions).toHaveLength(133);
    expect(payments).toHaveLength(128);
    expect(refunds).toHaveLength(5);
    const times = sampleRevenueTransactions.map((row) =>
      new Date(row.occurredAt).getTime(),
    );
    expect([...times].sort((a, b) => b - a)).toEqual(times);
  });

  it("split every payment into what the organizer gets and the fee", () => {
    for (const row of payments) {
      expect(row.organizerCents + row.feeCents).toBe(row.chargedCents);
      expect(row.feeCents).toBe(SAMPLE_FEE_CENTS);
      expect(row.stripeCostCents).toBeLessThan(0);
      expect(row.netCents).toBe(row.feeCents + (row.stripeCostCents ?? 0));
    }
  });

  it("return the whole fee on a refund, but not Stripe's cost", () => {
    for (const row of refunds) {
      expect(row.chargedCents).toBe(
        -(Math.abs(row.organizerCents) + SAMPLE_FEE_CENTS),
      );
      expect(row.feeCents).toBe(-SAMPLE_FEE_CENTS);
      expect(row.stripeCostCents).toBeNull();
      expect(row.netCents).toBe(-SAMPLE_FEE_CENTS);
    }
  });

  it("charge Stripe's cost at 2.36% of what was charged, like the design's example", () => {
    const example = payments.find((row) => row.chargedCents === 155_000);
    expect(example?.stripeCostCents).toBe(-3_658);
    expect(example?.netCents).toBe(1_342);
  });

  it("say where each net amount is, and which payout carried it", () => {
    for (const row of sampleRevenueTransactions) {
      expect(row.availableOn !== null).toBe(row.paidOut === "pending");
      expect(row.payoutId !== null).toBe(row.paidOut === "paid_out");
      if (row.payoutId) {
        expect(sampleRevenuePayouts.some((p) => p.id === row.payoutId)).toBe(
          true,
        );
      }
    }
    expect(
      sampleRevenueTransactions.filter((row) => row.paidOut === "pending"),
    ).toHaveLength(40);
  });
});

describe("the overview adds up from those lines", () => {
  const { breakdown } = sampleRevenueOverview;

  it("collects the fee on every payment and returns it on every refund", () => {
    expect(breakdown.paymentCount).toBe(128);
    expect(breakdown.feesCollectedCents).toBe(640_000);
    expect(breakdown.refundCount).toBe(5);
    expect(breakdown.feesReturnedCents).toBe(25_000);
  });

  it("subtracts Stripe's cost, which is the sum of the payments' costs", () => {
    const cost = payments.reduce(
      (sum, row) => sum - (row.stripeCostCents ?? 0),
      0,
    );
    expect(breakdown.stripeCostCents).toBe(cost);
    expect(breakdown.netCents).toBe(640_000 - 25_000 - cost);
    // The net of all lines is the same number.
    const netOfLines = sampleRevenueTransactions.reduce(
      (sum, row) => sum + row.netCents,
      0,
    );
    expect(netOfLines).toBe(breakdown.netCents);
  });

  it("adds the volume up from what was charged", () => {
    expect(sampleRevenueOverview.volumeCents).toBe(
      payments.reduce((sum, row) => sum + row.chargedCents, 0),
    );
  });

  it("charts every day of November, and the fees add up to the fees collected", () => {
    const { days } = sampleRevenueOverview;
    expect(days).toHaveLength(30);
    expect(days[0].date).toBe("2026-11-01");
    expect(days[29].date).toBe("2026-11-30");
    expect(days.reduce((sum, day) => sum + day.count, 0)).toBe(128);
    expect(days.reduce((sum, day) => sum + day.feesCents, 0)).toBe(640_000);
  });

  it("ranks the organizers by fees, as the design lists them", () => {
    const top = sampleRevenueOverview.topOrganizers;
    expect(top.map((org) => org.name)).toEqual([
      "Gujarat Tech Community",
      "Orbit Community",
      "Cloud Native Community",
      "Pune Design Collective",
      "Chennai Data Guild",
      "Hyderabad Product Club",
    ]);
    expect(top.map((org) => org.payments)).toEqual([61, 20, 16, 11, 11, 9]);
    expect(top.map((org) => org.refunds)).toEqual([3, 1, 1, 0, 0, 0]);
    // Fees are what was collected minus what was returned: 61 payments and 3 refunds is 58 fees.
    expect(top.map((org) => org.feesCents)).toEqual([
      290_000, 95_000, 75_000, 55_000, 55_000, 45_000,
    ]);
    expect(top.reduce((sum, org) => sum + org.payments, 0)).toBe(128);
    expect(top.reduce((sum, org) => sum + org.netCents, 0)).toBe(
      sampleRevenueOverview.breakdown.netCents,
    );
  });

  it("matches Stripe for every figure", () => {
    const { reconciliation } = sampleRevenueOverview;
    expect(reconciliation.status).toBe("match");
    expect(reconciliation.paymentsOurs).toBe(reconciliation.paymentsStripe);
    expect(reconciliation.feesOursCents).toBe(reconciliation.feesStripeCents);
  });

  it("has the design's payouts and balances", () => {
    expect(sampleRevenuePayouts).toHaveLength(4);
    expect(sampleRevenuePayouts.map((p) => p.amountCents)).toEqual([
      105_352, 61_060, 85_526, 64_238,
    ]);
    expect(sampleRevenuePayouts.map((p) => p.status)).toEqual([
      "in_transit",
      "paid",
      "paid",
      "paid",
    ]);
    expect(sampleBalances).toMatchObject({
      availableCents: 3_202,
      pendingCents: 31_928,
      inTransitCents: 105_352,
    });
    expect(sampleRevenueOverview.stripe.inTransit?.amountCents).toBe(
      sampleBalances.inTransitCents,
    );
  });
});

describe("revenueFor", () => {
  it("is the normal overview for 'normal' and 'stale'", () => {
    expect(revenueFor("normal")).toBe(sampleRevenueOverview);
    expect(revenueFor("stale")).toBe(sampleRevenueOverview);
  });

  it("has no payments to count in a range without any, but keeps the days", () => {
    const overview = revenueFor("no_payments");
    expect(overview.breakdown.paymentCount).toBe(0);
    expect(overview.topOrganizers).toEqual([]);
    expect(
      overview.days.every((day) => day.count === 0 && day.feesCents === 0),
    ).toBe(true);
  });

  it("loses money on every payment when the fee is zero", () => {
    const overview = revenueFor("zero_fee");
    expect(overview.fee.currentCents).toBe(0);
    expect(overview.breakdown.feesCollectedCents).toBe(0);
    expect(overview.breakdown.netCents).toBe(-41_238);
    expect(overview.breakdown.netCents).toBe(
      -overview.breakdown.stripeCostCents,
    );
  });

  it("goes below zero when refunds return more fees than were collected", () => {
    const { breakdown } = revenueFor("net_negative");
    expect(breakdown.netCents).toBeLessThan(0);
    expect(
      breakdown.feesCollectedCents -
        breakdown.feesReturnedCents -
        breakdown.stripeCostCents,
    ).toBe(breakdown.netCents);
  });

  it("hides the Stripe figures when Stripe does not answer, but keeps ours", () => {
    const overview = revenueFor("stripe_unavailable");
    expect(overview.stripe.available).toBe(false);
    expect(overview.stripe.balance).toBeNull();
    expect(overview.stripe.inTransit).toBeNull();
    expect(overview.breakdown.feesCollectedCents).toBe(640_000);
  });

  it("is one payment short on Stripe's side when the records differ", () => {
    const { reconciliation } = revenueFor("mismatch");
    expect(reconciliation.status).toBe("mismatch");
    expect(reconciliation.paymentsStripe).toBe(reconciliation.paymentsOurs - 1);
    expect(reconciliation.feesOursCents - reconciliation.feesStripeCents).toBe(
      SAMPLE_FEE_CENTS,
    );
  });

  it("has a balance below zero", () => {
    expect(
      revenueFor("balance_negative").stripe.balance?.availableCents,
    ).toBeLessThan(0);
  });

  it("adds up both fees of a range that spans a fee change", () => {
    const overview = revenueFor("fee_change");
    expect(overview.feeChange).toHaveLength(2);
    const total = overview.feeChange!.reduce(
      (sum, part) => sum + part.count * part.feeCents,
      0,
    );
    expect(total).toBe(720_000);
    expect(overview.breakdown.feesCollectedCents).toBe(total);
  });

  it("names the payout that failed", () => {
    expect(revenueFor("payout_failed").failedPayout?.status).toBe("failed");
  });

  it("covers every scenario", () => {
    const all: RevenueScenario[] = [
      "normal",
      "no_payments",
      "zero_fee",
      "net_negative",
      "stripe_unavailable",
      "mismatch",
      "balance_negative",
      "stale",
      "fee_change",
      "payout_failed",
    ];
    for (const scenario of all) expect(revenueFor(scenario)).toBeDefined();
  });
});
