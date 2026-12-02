import {
  sampleRevenuePayouts,
  sampleRevenueTransactions,
} from "../revenue.sample";
import {
  DEFAULT_PAYOUT_FILTERS,
  DEFAULT_RANGE,
  DEFAULT_TRANSACTION_FILTERS,
  dayKeyOf,
  daysIn,
  describeTransactionFilters,
  filterPayouts,
  filterTransactions,
  formatExact,
  formatRange,
  formatSigned,
  groupByOf,
  hasActiveTransactionFilters,
  monthsBetween,
  pageOf,
  presetRange,
  sumOfFees,
  toFeeBars,
  validateRange,
  type TransactionFilters,
} from "../revenue-view";

// 1 Dec 2026, 11:50 in India.
const NOW = new Date("2026-12-01T06:20:00.000Z");

const filters = (
  over: Partial<TransactionFilters> = {},
): TransactionFilters => ({
  ...DEFAULT_TRANSACTION_FILTERS,
  ...over,
});

describe("formatExact and formatSigned", () => {
  it("always writes two decimals, so the columns line up", () => {
    expect(formatExact(640_000)).toBe("$6,400.00");
    expect(formatExact(3_202)).toBe("$32.02");
    expect(formatExact(5)).toBe("$0.05");
  });

  it("writes a loss with a real minus sign, never as '$-119.-40'", () => {
    expect(formatSigned(-11_840)).toBe("−$118.40");
    expect(formatSigned(-5_000)).toBe("−$50.00");
    expect(formatSigned(-5)).toBe("−$0.05");
  });

  it("writes an amount above zero, and zero, plainly", () => {
    expect(formatSigned(1_342)).toBe("$13.42");
    expect(formatSigned(0)).toBe("$0.00");
  });
});

describe("dayKeyOf", () => {
  it("is the calendar day in India, not in UTC", () => {
    expect(dayKeyOf("2026-11-30T12:00:00.000Z")).toBe("2026-11-30");
    // 20:00 UTC on 30 Nov is already 1 Dec in India.
    expect(dayKeyOf("2026-11-30T20:00:00.000Z")).toBe("2026-12-01");
    expect(dayKeyOf(new Date("2026-12-01T06:20:00.000Z"))).toBe("2026-12-01");
  });
});

describe("presetRange", () => {
  it("counts the ready-made ranges from today, in India", () => {
    expect(presetRange("today", NOW)).toEqual({
      from: "2026-12-01",
      to: "2026-12-01",
    });
    expect(presetRange("7_days", NOW)).toEqual({
      from: "2026-11-25",
      to: "2026-12-01",
    });
    expect(presetRange("30_days", NOW)).toEqual({
      from: "2026-11-02",
      to: "2026-12-01",
    });
    expect(presetRange("this_month", NOW)).toEqual({
      from: "2026-12-01",
      to: "2026-12-01",
    });
    expect(presetRange("last_month", NOW)).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
    });
    expect(presetRange("this_year", NOW)).toEqual({
      from: "2026-01-01",
      to: "2026-12-01",
    });
  });

  it("has no range for a custom one: the person types it", () => {
    expect(presetRange("custom", NOW)).toBeNull();
  });

  it("finds the last month across a year boundary", () => {
    expect(
      presetRange("last_month", new Date("2027-01-15T06:00:00.000Z")),
    ).toEqual({
      from: "2026-12-01",
      to: "2026-12-31",
    });
  });
});

describe("daysIn and formatRange", () => {
  it("counts both ends", () => {
    expect(daysIn({ from: "2026-11-09", to: "2026-11-20" })).toBe(12);
    expect(daysIn({ from: "2026-12-01", to: "2026-12-01" })).toBe(1);
  });

  it("writes a range the way the board does", () => {
    expect(formatRange({ from: "2026-11-01", to: "2026-11-30" })).toBe(
      "1 – 30 Nov 2026",
    );
    expect(formatRange({ from: "2026-10-05", to: "2026-11-03" })).toBe(
      "5 Oct – 3 Nov 2026",
    );
    expect(formatRange({ from: "2026-12-01", to: "2027-01-31" })).toBe(
      "1 Dec 2026 – 31 Jan 2027",
    );
    expect(formatRange({ from: "2026-12-01", to: "2026-12-01" })).toBe(
      "1 Dec 2026",
    );
  });
});

describe("validateRange", () => {
  it("accepts a normal range", () => {
    expect(validateRange({ from: "2026-11-09", to: "2026-11-20" })).toEqual({
      ok: true,
    });
    expect(validateRange(DEFAULT_RANGE)).toEqual({ ok: true });
  });

  it("asks for both dates", () => {
    expect(validateRange({ from: "", to: "2026-11-20" })).toEqual({
      ok: false,
      message: "Pick both a start and an end date.",
    });
  });

  it("refuses a start after the end, with the board's words", () => {
    expect(validateRange({ from: "2026-11-21", to: "2026-11-09" })).toEqual({
      ok: false,
      message:
        "The start date is after the end date. Pick a start date on or before 9 Nov 2026.",
    });
  });

  it("refuses a range longer than 12 months, and says how long it is", () => {
    expect(validateRange({ from: "2026-01-01", to: "2027-03-01" })).toEqual({
      ok: false,
      message: "Pick a range of 12 months or less. This one is 14 months.",
    });
  });

  it("accepts exactly 12 months and a whole year", () => {
    expect(validateRange({ from: "2026-01-01", to: "2026-12-31" })).toEqual({
      ok: true,
    });
    expect(validateRange({ from: "2025-12-02", to: "2026-12-01" })).toEqual({
      ok: true,
    });
  });
});

describe("monthsBetween", () => {
  it("counts the fewest whole months from the start that reach the end", () => {
    expect(monthsBetween({ from: "2026-11-01", to: "2026-11-30" })).toBe(1);
    expect(monthsBetween({ from: "2026-11-01", to: "2026-12-01" })).toBe(1);
    expect(monthsBetween({ from: "2026-11-01", to: "2026-12-02" })).toBe(2);
    expect(monthsBetween({ from: "2026-01-01", to: "2026-12-31" })).toBe(12);
    expect(monthsBetween({ from: "2026-01-01", to: "2027-03-01" })).toBe(14);
  });

  it("reaches the last day of a shorter month from a start on the 31st", () => {
    expect(monthsBetween({ from: "2026-01-31", to: "2026-02-28" })).toBe(1);
  });
});

describe("groupByOf", () => {
  it("groups by day up to 31 days, by week up to 120, then by month", () => {
    expect(groupByOf({ from: "2026-11-01", to: "2026-12-01" })).toBe("day");
    expect(groupByOf({ from: "2026-11-01", to: "2026-12-02" })).toBe("week");
    expect(groupByOf({ from: "2026-08-01", to: "2026-11-28" })).toBe("week");
    expect(groupByOf({ from: "2026-01-01", to: "2026-12-31" })).toBe("month");
  });
});

describe("the fee chart", () => {
  const days = [
    { date: "2026-11-09", count: 4, feesCents: 20_000 },
    { date: "2026-11-10", count: 6, feesCents: 30_000 },
  ];

  it("turns days into bars", () => {
    expect(toFeeBars(days)).toEqual([
      { key: "2026-11-09", label: "Mon 9 Nov", count: 4, amount: 20_000 },
      { key: "2026-11-10", label: "Tue 10 Nov", count: 6, amount: 30_000 },
    ]);
    expect(sumOfFees(days)).toBe(50_000);
  });
});

describe("filterTransactions", () => {
  it("keeps every line of November with the defaults", () => {
    expect(
      filterTransactions(sampleRevenueTransactions, filters()),
    ).toHaveLength(133);
  });

  it("limits to a date range, in India days, both ends included", () => {
    const rows = filterTransactions(
      sampleRevenueTransactions,
      filters({ range: { from: "2026-11-29", to: "2026-11-30" } }),
    );
    expect(rows.length).toBeGreaterThan(0);
    expect(
      rows.every((row) =>
        ["2026-11-29", "2026-11-30"].includes(dayKeyOf(row.occurredAt)),
      ),
    ).toBe(true);
    expect(
      filterTransactions(
        sampleRevenueTransactions,
        filters({ range: { from: "2026-12-01", to: "2026-12-31" } }),
      ),
    ).toEqual([]);
  });

  it("separates payments from refunds", () => {
    expect(
      filterTransactions(
        sampleRevenueTransactions,
        filters({ type: "refund" }),
      ),
    ).toHaveLength(5);
    expect(
      filterTransactions(
        sampleRevenueTransactions,
        filters({ type: "payment" }),
      ),
    ).toHaveLength(128);
  });

  it("filters by organizer and by where the net amount is", () => {
    const orbit = filterTransactions(
      sampleRevenueTransactions,
      filters({ organizer: "org-orbit" }),
    );
    expect(orbit).toHaveLength(21);
    expect(orbit.every((row) => row.organizerId === "org-orbit")).toBe(true);
    expect(
      filterTransactions(
        sampleRevenueTransactions,
        filters({ paidOut: "available" }),
      ),
    ).toHaveLength(8);
  });

  it("searches the buyer, the item, the event and the organizer, ignoring case", () => {
    expect(
      filterTransactions(
        sampleRevenueTransactions,
        filters({ search: "ORBIT lightning" }),
      ).length,
    ).toBeGreaterThan(0);
    expect(
      filterTransactions(
        sampleRevenueTransactions,
        filters({ search: "arjun singh" }),
      ).length,
    ).toBeGreaterThan(0);
    expect(
      filterTransactions(sampleRevenueTransactions, filters({ search: "zzz" })),
    ).toEqual([]);
  });

  it("knows when a filter is set (the date range does not count)", () => {
    expect(hasActiveTransactionFilters(DEFAULT_TRANSACTION_FILTERS)).toBe(
      false,
    );
    expect(
      hasActiveTransactionFilters(
        filters({ range: { from: "2026-11-02", to: "2026-11-03" } }),
      ),
    ).toBe(false);
    expect(hasActiveTransactionFilters(filters({ search: "x" }))).toBe(true);
    expect(hasActiveTransactionFilters(filters({ type: "refund" }))).toBe(true);
    expect(
      hasActiveTransactionFilters(filters({ organizer: "org-orbit" })),
    ).toBe(true);
    expect(hasActiveTransactionFilters(filters({ paidOut: "pending" }))).toBe(
      true,
    );
  });

  it("names what was asked for", () => {
    expect(
      describeTransactionFilters(filters({ search: "orbit 2027" }), null),
    ).toBe("Nothing found for “orbit 2027” in this date range.");
    expect(
      describeTransactionFilters(
        filters({ type: "refund", paidOut: "paid_out" }),
        "Orbit Community",
      ),
    ).toBe(
      "Nothing found for refunds, Orbit Community, paid out: paid out in this date range.",
    );
    expect(describeTransactionFilters(filters(), null)).toBe(
      "Nothing found in this date range.",
    );
  });
});

describe("filterPayouts", () => {
  it("keeps the four November payouts by default", () => {
    expect(
      filterPayouts(sampleRevenuePayouts, DEFAULT_PAYOUT_FILTERS),
    ).toHaveLength(4);
  });

  it("filters by status and by date range", () => {
    expect(
      filterPayouts(sampleRevenuePayouts, {
        ...DEFAULT_PAYOUT_FILTERS,
        status: "paid",
      }),
    ).toHaveLength(3);
    expect(
      filterPayouts(sampleRevenuePayouts, {
        ...DEFAULT_PAYOUT_FILTERS,
        status: "failed",
      }),
    ).toEqual([]);
    expect(
      filterPayouts(sampleRevenuePayouts, {
        status: "all",
        range: { from: "2026-11-20", to: "2026-11-30" },
      }),
    ).toHaveLength(2);
  });

  it("slices a page, starting at 1", () => {
    expect(pageOf([1, 2, 3, 4, 5], 2, 2)).toEqual([3, 4]);
  });
});
