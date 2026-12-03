import {
  sampleTransactions,
  samplePayouts,
  SAMPLE_NOW,
} from "../earnings.sample";
import {
  DEFAULT_PAYOUT_FILTERS,
  DEFAULT_TRANSACTION_FILTERS,
  describeTransactionFilters,
  filterPayouts,
  filterTransactions,
  formatCalendarDay,
  formatDay,
  formatDayTime,
  formatLongDay,
  formatShortDay,
  formatTime,
  formatWeekdayDay,
  hasActiveTransactionFilters,
  pageOf,
  payoutTiming,
  periodPhrase,
  sumOfDays,
  toDailyBars,
  type PayoutFilters,
  type TransactionFilters,
} from "../earnings-view";

const filters = (
  over: Partial<TransactionFilters> = {},
): TransactionFilters => ({
  ...DEFAULT_TRANSACTION_FILTERS,
  period: "all_time",
  ...over,
});

const payoutFilters = (over: Partial<PayoutFilters> = {}): PayoutFilters => ({
  ...DEFAULT_PAYOUT_FILTERS,
  ...over,
});

describe("dates, in India time", () => {
  it("writes a moment the way the clock in India shows it", () => {
    // 12:52 UTC is 18:22 in India.
    const iso = "2026-11-10T12:52:00.000Z";
    expect(formatDay(iso)).toBe("10 Nov 2026");
    expect(formatShortDay(iso)).toBe("10 Nov");
    expect(formatTime(iso)).toBe("18:22");
    expect(formatDayTime(iso)).toBe("10 Nov 2026, 18:22");
    expect(formatWeekdayDay(iso)).toBe("Tue 10 Nov");
    expect(formatLongDay(iso)).toBe("Tue 10 Nov 2026");
  });

  it("moves to the next day when it is already tomorrow in India", () => {
    // 20:00 UTC on 31 Oct is 01:30 on 1 Nov in India.
    expect(formatShortDay("2026-10-31T20:00:00.000Z")).toBe("1 Nov");
  });

  it("writes a calendar day without shifting it", () => {
    expect(formatCalendarDay("2026-11-10")).toBe("Tue 10 Nov");
    expect(formatCalendarDay("2026-12-01")).toBe("Tue 1 Dec");
  });

  it("names a period in a sentence", () => {
    expect(periodPhrase("30_days")).toBe("last 30 days");
    expect(periodPhrase("this_year")).toBe("this year");
    expect(periodPhrase("custom")).toBe("the chosen dates");
  });
});

describe("the per-day chart", () => {
  const days = [
    { date: "2026-11-12", count: 2, amountCents: 79_800 },
    { date: "2026-11-13", count: 1, amountCents: -100_100 },
  ];

  it("turns days into bars, keeping a negative day negative", () => {
    expect(toDailyBars(days)).toEqual([
      { key: "2026-11-12", label: "Thu 12 Nov", count: 2, amount: 79_800 },
      { key: "2026-11-13", label: "Fri 13 Nov", count: 1, amount: -100_100 },
    ]);
  });

  it("adds the days up", () => {
    expect(sumOfDays(days)).toBe(-20_300);
    expect(sumOfDays([])).toBe(0);
  });
});

describe("payoutTiming", () => {
  const [inTransit, paid, failed] = [
    samplePayouts[0],
    samplePayouts[1],
    samplePayouts[2],
  ];

  it("says when an in-transit payout arrives", () => {
    expect(payoutTiming(inTransit)).toBe("Sent 27 Nov · Arrives Wed 2 Dec");
  });

  it("says when a paid payout arrived", () => {
    expect(payoutTiming(paid)).toBe("Sent 20 Nov · Arrived 25 Nov");
  });

  it("says a failed payout went back to the balance", () => {
    expect(payoutTiming(failed)).toBe("Sent 13 Nov · Returned to your balance");
  });
});

describe("filterTransactions", () => {
  it("keeps every line with no filter", () => {
    expect(
      filterTransactions(sampleTransactions, filters(), SAMPLE_NOW),
    ).toHaveLength(65);
  });

  it("separates payments from refunds", () => {
    expect(
      filterTransactions(
        sampleTransactions,
        filters({ type: "refund" }),
        SAMPLE_NOW,
      ),
    ).toHaveLength(4);
    expect(
      filterTransactions(
        sampleTransactions,
        filters({ type: "payment" }),
        SAMPLE_NOW,
      ),
    ).toHaveLength(61);
  });

  it("filters by where the money is", () => {
    const pending = filterTransactions(
      sampleTransactions,
      filters({ balance: "pending" }),
      SAMPLE_NOW,
    );
    expect(pending).toHaveLength(20);
    expect(pending.every((row) => row.balance === "pending")).toBe(true);
    expect(
      filterTransactions(
        sampleTransactions,
        filters({ balance: "available" }),
        SAMPLE_NOW,
      ),
    ).toHaveLength(8);
  });

  it("filters by event", () => {
    const rows = filterTransactions(
      sampleTransactions,
      filters({ event: "Surat Dev Meetup #14" }),
      SAMPLE_NOW,
    );
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((row) => row.eventTitle === "Surat Dev Meetup #14")).toBe(
      true,
    );
  });

  it("searches the buyer, the item and the event, ignoring case", () => {
    const byBuyer = filterTransactions(
      sampleTransactions,
      filters({ search: "shreya" }),
      SAMPLE_NOW,
    );
    expect(byBuyer.length).toBeGreaterThan(0);
    expect(byBuyer.every((row) => row.who === "Shreya Ghosh")).toBe(true);
    expect(
      filterTransactions(
        sampleTransactions,
        filters({ search: "type-safe" }),
        SAMPLE_NOW,
      ).length,
    ).toBeGreaterThan(0);
    expect(
      filterTransactions(
        sampleTransactions,
        filters({ search: "zzz" }),
        SAMPLE_NOW,
      ),
    ).toEqual([]);
  });

  it("limits to the last 7 days, counted from the given moment", () => {
    const rows = filterTransactions(
      sampleTransactions,
      filters({ period: "7_days" }),
      SAMPLE_NOW,
    );
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThan(65);
    const cutoff = SAMPLE_NOW.getTime() - 7 * 24 * 60 * 60 * 1000;
    expect(
      rows.every((row) => new Date(row.occurredAt).getTime() >= cutoff),
    ).toBe(true);
  });

  it("combines filters", () => {
    const rows = filterTransactions(
      sampleTransactions,
      filters({ type: "refund", balance: "paid_out" }),
      SAMPLE_NOW,
    );
    expect(
      rows.every((row) => row.kind === "refund" && row.balance === "paid_out"),
    ).toBe(true);
  });
});

describe("filterPayouts", () => {
  it("keeps every payout with no filter", () => {
    expect(
      filterPayouts(samplePayouts, payoutFilters(), SAMPLE_NOW),
    ).toHaveLength(13);
  });

  it("filters by status", () => {
    expect(
      filterPayouts(
        samplePayouts,
        payoutFilters({ status: "failed" }),
        SAMPLE_NOW,
      ),
    ).toHaveLength(1);
    expect(
      filterPayouts(
        samplePayouts,
        payoutFilters({ status: "in_transit" }),
        SAMPLE_NOW,
      ),
    ).toHaveLength(1);
    expect(
      filterPayouts(
        samplePayouts,
        payoutFilters({ status: "paid" }),
        SAMPLE_NOW,
      ),
    ).toHaveLength(11);
  });

  it("limits by period", () => {
    const rows = filterPayouts(
      samplePayouts,
      payoutFilters({ period: "30_days" }),
      SAMPLE_NOW,
    );
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThan(13);
  });
});

describe("transaction filter helpers", () => {
  it("knows when a filter is set (the default period does not count)", () => {
    expect(hasActiveTransactionFilters(DEFAULT_TRANSACTION_FILTERS)).toBe(
      false,
    );
    expect(hasActiveTransactionFilters(filters({ period: "30_days" }))).toBe(
      false,
    );
    expect(hasActiveTransactionFilters(filters({ search: "  " }))).toBe(true);
    expect(hasActiveTransactionFilters(filters({ type: "refund" }))).toBe(true);
    expect(hasActiveTransactionFilters(filters({ balance: "pending" }))).toBe(
      true,
    );
    expect(hasActiveTransactionFilters(filters({ event: "x" }))).toBe(true);
  });

  it("names what was asked for", () => {
    expect(
      describeTransactionFilters(
        filters({ search: "kavita", period: "30_days" }),
      ),
    ).toBe("Nothing found for “kavita” in last 30 days.");
    expect(
      describeTransactionFilters(
        filters({ type: "refund", balance: "pending" }),
      ),
    ).toBe("Nothing found for refunds, balance pending in all time.");
    expect(describeTransactionFilters(filters({ period: "7_days" }))).toBe(
      "Nothing found in last 7 days.",
    );
  });

  it("slices a page, starting at 1", () => {
    const rows = [1, 2, 3, 4, 5];
    expect(pageOf(rows, 1, 2)).toEqual([1, 2]);
    expect(pageOf(rows, 3, 2)).toEqual([5]);
  });
});
