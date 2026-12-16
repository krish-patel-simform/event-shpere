import {
  analyticsRangeQuerySchema,
  ANALYTICS_MAX_RANGE_DAYS,
  attendanceSchema,
  pollParticipationSchema,
  ticketSalesSchema,
} from "../organizer-analytics.schemas";

describe("analyticsRangeQuerySchema", () => {
  it("accepts no range at all (the server uses the default)", () => {
    expect(analyticsRangeQuerySchema.parse({})).toEqual({});
  });

  it("accepts both ends, and one day as a range", () => {
    expect(
      analyticsRangeQuerySchema.parse({ from: "2026-12-01", to: "2026-12-14" }),
    ).toEqual({ from: "2026-12-01", to: "2026-12-14" });
    expect(
      analyticsRangeQuerySchema.safeParse({
        from: "2026-12-01",
        to: "2026-12-01",
      }).success,
    ).toBe(true);
  });

  it.each([
    ["only from", { from: "2026-12-01" }],
    ["only to", { to: "2026-12-01" }],
  ])("refuses %s: both or neither", (_name, query) => {
    expect(analyticsRangeQuerySchema.safeParse(query).success).toBe(false);
  });

  it("refuses a from that is after the to", () => {
    expect(
      analyticsRangeQuerySchema.safeParse({
        from: "2026-12-14",
        to: "2026-12-01",
      }).success,
    ).toBe(false);
  });

  it("refuses text that is not a real day", () => {
    for (const bad of ["tomorrow", "2026-02-31", "14-12-2026", ""]) {
      expect(
        analyticsRangeQuerySchema.safeParse({ from: bad, to: "2026-12-14" })
          .success,
      ).toBe(false);
    }
  });

  it(`allows ${ANALYTICS_MAX_RANGE_DAYS} days and refuses one more`, () => {
    // 2026-01-01 + 365 days = 2026-12-31: 365 days. 2028 is a leap year: 2028-01-01 to
    // 2028-12-31 is exactly 366 days.
    expect(
      analyticsRangeQuerySchema.safeParse({
        from: "2028-01-01",
        to: "2028-12-31",
      }).success,
    ).toBe(true);
    expect(
      analyticsRangeQuerySchema.safeParse({
        from: "2027-12-31",
        to: "2028-12-31",
      }).success,
    ).toBe(false);
  });
});

describe("the analytics responses", () => {
  const range = { from: "2026-12-01", to: "2026-12-02" };

  it("ticketSalesSchema accepts days with zeros and refuses a negative amount", () => {
    const day = { date: "2026-12-01", amountCents: 0, tickets: 0 };
    expect(
      ticketSalesSchema.safeParse({
        ...range,
        days: [day],
        totalCents: 0,
        totalTickets: 0,
      }).success,
    ).toBe(true);
    expect(
      ticketSalesSchema.safeParse({
        ...range,
        days: [{ ...day, amountCents: -1 }],
        totalCents: 0,
        totalTickets: 0,
      }).success,
    ).toBe(false);
  });

  it("attendanceSchema needs a uuid id and whole counts", () => {
    const event = {
      id: "22222222-2222-4222-8222-222222222222",
      title: "Day",
      registered: 10,
      attended: 7,
    };
    expect(
      attendanceSchema.safeParse({ ...range, events: [event] }).success,
    ).toBe(true);
    expect(
      attendanceSchema.safeParse({
        ...range,
        events: [{ ...event, attended: 7.5 }],
      }).success,
    ).toBe(false);
  });

  it("pollParticipationSchema accepts no slices", () => {
    expect(
      pollParticipationSchema.safeParse({
        ...range,
        slices: [],
        totalParticipations: 0,
      }).success,
    ).toBe(true);
  });
});
