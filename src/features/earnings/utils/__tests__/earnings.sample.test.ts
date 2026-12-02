import {
  overviewFor,
  sampleDays,
  sampleOverview,
  samplePayoutDetail,
  samplePayouts,
  sampleTransactions,
  type OverviewScenario,
} from "../earnings.sample";

describe("the sample data adds up", () => {
  it("has 30 days that add up to what the overview says was earned after refunds", () => {
    expect(sampleDays).toHaveLength(30);
    const earned = sampleDays.reduce((sum, day) => sum + day.amountCents, 0);
    // Sales $57,064 minus refunds $3,400.
    expect(earned).toBe(5_706_400 - 340_000);
    expect(sampleDays.reduce((sum, day) => sum + day.count, 0)).toBe(
      sampleOverview.summary.paymentCount,
    );
  });

  it("has a day below zero, for the chart's danger colour", () => {
    expect(sampleDays.some((day) => day.amountCents < 0)).toBe(true);
  });

  it("lists the event table so it adds up to the overview's sales and refunds", () => {
    const sales = sampleOverview.events.reduce(
      (sum, e) => sum + e.salesCents,
      0,
    );
    const refunded = sampleOverview.events.reduce(
      (sum, e) => sum + e.refundedCents,
      0,
    );
    expect(sales).toBe(sampleOverview.summary.salesCents);
    expect(refunded).toBe(sampleOverview.summary.refundedCents);
    for (const event of sampleOverview.events) {
      expect(event.netCents).toBe(event.salesCents - event.refundedCents);
    }
  });

  it("has 13 payouts, newest first, with one in transit and one failed", () => {
    expect(samplePayouts).toHaveLength(13);
    const times = samplePayouts.map((p) => new Date(p.sentAt).getTime());
    expect([...times].sort((a, b) => b - a)).toEqual(times);
    expect(samplePayouts.filter((p) => p.status === "in_transit")).toHaveLength(
      1,
    );
    expect(samplePayouts.filter((p) => p.status === "failed")).toHaveLength(1);
    expect(
      samplePayouts.find((p) => p.status === "failed")?.arrivesAt,
    ).toBeNull();
  });

  it("has 65 transactions, 4 of them refunds, newest first", () => {
    expect(sampleTransactions).toHaveLength(65);
    expect(sampleTransactions.filter((t) => t.kind === "refund")).toHaveLength(
      4,
    );
    expect(
      sampleTransactions
        .filter((t) => t.kind === "refund")
        .every((t) => t.amountCents < 0),
    ).toBe(true);
    const times = sampleTransactions.map((t) =>
      new Date(t.occurredAt).getTime(),
    );
    expect([...times].sort((a, b) => b - a)).toEqual(times);
  });

  it("gives each transaction the right balance details", () => {
    for (const row of sampleTransactions) {
      expect(row.availableOn !== null).toBe(row.balance === "pending");
      expect(row.payoutId !== null).toBe(row.balance === "paid_out");
      if (row.payoutId) {
        expect(samplePayouts.some((p) => p.id === row.payoutId)).toBe(true);
      }
    }
    expect(
      sampleTransactions.filter((t) => t.balance === "pending"),
    ).toHaveLength(20);
  });
});

describe("samplePayoutDetail", () => {
  it("lists lines that add up exactly to the payout, for every payout", () => {
    for (const payout of samplePayouts) {
      const detail = samplePayoutDetail(payout.id);
      expect(detail).not.toBeNull();
      const sum = detail!.lines.reduce(
        (total, line) => total + line.amountCents,
        0,
      );
      expect(sum).toBe(payout.amountCents);
    }
  });

  it("lists the board's 15 payments for the in-transit payout", () => {
    const detail = samplePayoutDetail(samplePayouts[0].id)!;
    expect(detail.lines).toHaveLength(15);
    expect(detail.lines.every((line) => line.kind === "payment")).toBe(true);
  });

  it("lists a refund inside a payout that carried one", () => {
    const withRefund = samplePayouts.find((p) => p.refundCount > 0)!;
    const detail = samplePayoutDetail(withRefund.id)!;
    expect(detail.lines.some((line) => line.kind === "refund")).toBe(true);
  });

  it("answers null for an id that is not a payout", () => {
    expect(samplePayoutDetail("po_nope")).toBeNull();
  });

  it("sends a payout to the bank a few minutes after creating it", () => {
    const detail = samplePayoutDetail(samplePayouts[0].id)!;
    expect(
      new Date(detail.sentToBankAt!).getTime() -
        new Date(detail.createdAt).getTime(),
    ).toBe(5 * 60_000);
  });
});

describe("overviewFor", () => {
  it("is the normal overview for 'normal'", () => {
    expect(overviewFor("normal")).toBe(sampleOverview);
  });

  it("has nothing to show for an organizer with no payout account", () => {
    const overview = overviewFor("not_connected");
    expect(overview.account.state).toBe("not_connected");
    expect(overview.balance.availableCents).toBe(0);
    expect(overview.days).toEqual([]);
    expect(overview.recentPayouts).toEqual([]);
  });

  it("pauses the next payout when Stripe restricts the account", () => {
    const overview = overviewFor("restricted");
    expect(overview.account.state).toBe("restricted");
    expect(overview.balance.nextPayoutAt).toBeNull();
    expect(overview.balance.availableCents).toBe(
      sampleOverview.balance.availableCents,
    );
  });

  it("remembers when the account was disconnected", () => {
    const overview = overviewFor("disconnected");
    expect(overview.account.state).toBe("disconnected");
    expect(overview.account.disconnectedOn).not.toBeNull();
  });

  it("names the failed payout and adds its money back to the balance", () => {
    const overview = overviewFor("payout_failed");
    expect(overview.failedPayout?.status).toBe("failed");
    expect(overview.balance.availableCents).toBe(2_188_300);
  });

  it("owes the platform when refunds outweigh the balance", () => {
    const overview = overviewFor("negative_balance");
    expect(overview.balance.availableCents).toBe(0);
    expect(overview.balance.owedToPlatformCents).toBe(150_000);
  });

  it("holds the first payout of a new account", () => {
    const overview = overviewFor("first_payout_held");
    expect(overview.account.firstPayoutFrom).not.toBeNull();
    expect(overview.balance.nextPayoutAt).toBeNull();
    expect(overview.recentPayouts).toEqual([]);
  });

  it("has no sales in a period without any, but keeps the balance", () => {
    const overview = overviewFor("no_sales");
    expect(overview.summary.paymentCount).toBe(0);
    expect(overview.days).toEqual([]);
    expect(overview.balance.availableCents).toBe(
      sampleOverview.balance.availableCents,
    );
  });

  it("covers every scenario", () => {
    const all: OverviewScenario[] = [
      "normal",
      "not_connected",
      "restricted",
      "disconnected",
      "payout_failed",
      "negative_balance",
      "first_payout_held",
      "no_sales",
      "stale",
    ];
    for (const scenario of all) {
      expect(overviewFor(scenario)).toBeDefined();
    }
  });
});
