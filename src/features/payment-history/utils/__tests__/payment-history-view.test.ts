import {
  failedLine,
  paymentLine,
  refundLine,
} from "../../__fixtures__/payment-history";
import {
  DEFAULT_FILTERS,
  describeFilters,
  hasActiveFilters,
  pageCountOf,
  pageNumbers,
  receiptAvailability,
  refundReasonLabel,
  toQuery,
  type HistoryFilters,
} from "../payment-history-view";

const filters = (over: Partial<HistoryFilters> = {}): HistoryFilters => ({
  ...DEFAULT_FILTERS,
  ...over,
});

describe("toQuery", () => {
  it("leaves out an empty search and the custom dates of another period", () => {
    expect(
      toQuery(
        filters({ search: "  ", from: "2026-11-01", to: "2026-11-30" }),
        1,
        10,
      ),
    ).toEqual({
      page: 1,
      pageSize: 10,
      search: undefined,
      activity: "all",
      status: "all",
      item: "all",
      period: "12_months",
      from: undefined,
      to: undefined,
    });
  });

  it("trims the search and sends the custom dates with the custom period", () => {
    expect(
      toQuery(
        filters({
          search: " hack ",
          activity: "refunds",
          status: "failed",
          item: "session_seat",
          period: "custom",
          from: "2026-11-01",
          to: "",
        }),
        3,
        25,
      ),
    ).toEqual({
      page: 3,
      pageSize: 25,
      search: "hack",
      activity: "refunds",
      status: "failed",
      item: "session_seat",
      period: "custom",
      from: "2026-11-01",
      to: undefined,
    });
  });
});

describe("hasActiveFilters", () => {
  it("is false for the defaults and true once anything changes", () => {
    expect(hasActiveFilters(DEFAULT_FILTERS)).toBe(false);
    expect(hasActiveFilters(filters({ search: "  " }))).toBe(false);
    expect(hasActiveFilters(filters({ search: "x" }))).toBe(true);
    expect(hasActiveFilters(filters({ period: "30_days" }))).toBe(true);
    expect(hasActiveFilters(filters({ item: "event_ticket" }))).toBe(true);
  });
});

describe("describeFilters", () => {
  it("names what was asked for", () => {
    expect(describeFilters(filters({ search: "Hack", status: "failed" }))).toBe(
      "Nothing found for “Hack”, status Failed in this period.",
    );
    expect(describeFilters(filters({ item: "session_seat" }))).toBe(
      "Nothing found for session seats in this period.",
    );
    expect(describeFilters(filters())).toBe("Nothing found in this period.");
  });
});

describe("pages", () => {
  it("counts pages, at least one", () => {
    expect(pageCountOf(14, 10)).toBe(2);
    expect(pageCountOf(0, 10)).toBe(1);
  });

  it("lists every page when there are few", () => {
    expect(pageNumbers(1, 1)).toEqual([1]);
    expect(pageNumbers(3, 5)).toEqual([1, 2, 3, 4, 5]);
  });

  it("skips pages with a gap when there are many", () => {
    expect(pageNumbers(1, 12)).toEqual([1, 2, "gap", 12]);
    expect(pageNumbers(6, 12)).toEqual([1, "gap", 5, 6, 7, "gap", 12]);
    expect(pageNumbers(12, 12)).toEqual([1, "gap", 11, 12]);
  });
});

describe("receiptAvailability", () => {
  it("gives a receipt to a payment, also one refunded later or with a refund on its way", () => {
    expect(receiptAvailability(paymentLine())).toBe("available");
    expect(receiptAvailability(paymentLine({ status: "refunded" }))).toBe(
      "available",
    );
    expect(
      receiptAvailability(paymentLine({ status: "refund_in_progress" })),
    ).toBe("available");
    expect(receiptAvailability(refundLine())).toBe("available");
  });

  it("makes a refund on its way wait for its receipt", () => {
    expect(
      receiptAvailability(refundLine({ status: "refund_processing" })),
    ).toBe("after_refund");
  });

  it("gives none to a failed attempt or a refused refund", () => {
    expect(receiptAvailability(failedLine())).toBe("none");
    expect(receiptAvailability(refundLine({ status: "refund_failed" }))).toBe(
      "none",
    );
  });
});

describe("refundReasonLabel", () => {
  it("says what the organiser cancelled", () => {
    expect(refundReasonLabel("organizer_cancelled", "event_ticket")).toBe(
      "Event cancelled by the organiser",
    );
    expect(refundReasonLabel("organizer_cancelled", "session_seat")).toBe(
      "Session cancelled by the organiser",
    );
  });

  it("words the other reasons", () => {
    expect(refundReasonLabel("user_cancelled", "event_ticket")).toBe(
      "Cancelled by you",
    );
    expect(refundReasonLabel("seat_unavailable", "session_seat")).toBe(
      "The seat was no longer available",
    );
    expect(refundReasonLabel("duplicate_payment", "event_ticket")).toBe(
      "Duplicate payment",
    );
  });
});
