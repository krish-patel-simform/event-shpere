import {
  containsPattern,
  lineStatusesFor,
  periodRange,
  twelveMonthsBefore,
} from "../payment-history-filters";
import { parseDbTimestamp } from "../parse-db-timestamp";

const NOW = new Date("2026-12-01T06:00:00.000Z");

describe("lineStatusesFor", () => {
  it("has no filter for 'all'", () => {
    expect(lineStatusesFor("all")).toBeNull();
  });

  it("lets Refunded, Refund in progress and Failed also find refund lines", () => {
    expect(lineStatusesFor("refunded")).toEqual([
      "refunded",
      "refund_succeeded",
    ]);
    expect(lineStatusesFor("refund_in_progress")).toEqual([
      "refund_in_progress",
      "refund_processing",
    ]);
    expect(lineStatusesFor("failed")).toEqual(["failed", "refund_failed"]);
  });

  it("keeps Succeeded and Partially refunded to payment lines", () => {
    expect(lineStatusesFor("succeeded")).toEqual(["succeeded"]);
    expect(lineStatusesFor("partially_refunded")).toEqual([
      "partially_refunded",
    ]);
  });
});

describe("periodRange", () => {
  it("starts 12 months and 30 days back, with no end", () => {
    expect(periodRange({ period: "12_months" }, NOW)).toEqual({
      start: new Date("2025-12-01T06:00:00.000Z"),
      end: null,
    });
    expect(periodRange({ period: "30_days" }, NOW)).toEqual({
      start: new Date("2026-11-01T06:00:00.000Z"),
      end: null,
    });
    expect(twelveMonthsBefore(NOW)).toEqual(
      new Date("2025-12-01T06:00:00.000Z"),
    );
  });

  it("starts this year on 1 January in India time", () => {
    // 1 Jan 00:00 IST is 31 Dec 18:30 UTC.
    expect(periodRange({ period: "this_year" }, NOW).start).toEqual(
      new Date("2025-12-31T18:30:00.000Z"),
    );
  });

  it("moves to the new year when it has already started in India but not in UTC", () => {
    const newYearEveUtc = new Date("2026-12-31T20:00:00.000Z");
    expect(periodRange({ period: "this_year" }, newYearEveUtc).start).toEqual(
      new Date("2026-12-31T18:30:00.000Z"),
    );
  });

  it("includes both days of a custom range, in India time", () => {
    expect(
      periodRange(
        { period: "custom", from: "2026-11-10", to: "2026-11-10" },
        NOW,
      ),
    ).toEqual({
      start: new Date("2026-11-09T18:30:00.000Z"),
      end: new Date("2026-11-10T18:29:59.999Z"),
    });
  });

  it("leaves a custom range's open side open", () => {
    expect(
      periodRange({ period: "custom", from: "2026-11-20" }, NOW).end,
    ).toBeNull();
    expect(
      periodRange({ period: "custom", to: "2026-11-20" }, NOW).start,
    ).toBeNull();
  });
});

describe("containsPattern", () => {
  it("wraps the text in % for 'contains'", () => {
    expect(containsPattern("hack")).toBe("%hack%");
  });

  it("escapes the characters LIKE treats as wildcards", () => {
    expect(containsPattern("100%")).toBe("%100\\%%");
    expect(containsPattern("a_b")).toBe("%a\\_b%");
    expect(containsPattern("c:\\x")).toBe("%c:\\\\x%");
  });
});

describe("parseDbTimestamp", () => {
  it("keeps a Date as it is", () => {
    const date = new Date("2026-11-26T04:45:00.000Z");
    expect(parseDbTimestamp(date)).toBe(date);
  });

  it("reads Postgres's text form, with an offset of whole hours", () => {
    expect(parseDbTimestamp("2026-11-26 04:45:00+00").toISOString()).toBe(
      "2026-11-26T04:45:00.000Z",
    );
    expect(parseDbTimestamp("2026-11-26 10:15:00.5+05:30").toISOString()).toBe(
      "2026-11-26T04:45:00.500Z",
    );
  });

  it("reads plain ISO text", () => {
    expect(parseDbTimestamp("2026-11-26T04:45:00.000Z").toISOString()).toBe(
      "2026-11-26T04:45:00.000Z",
    );
  });
});
