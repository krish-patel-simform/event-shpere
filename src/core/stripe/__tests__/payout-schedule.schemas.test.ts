import {
  payoutScheduleDtoSchema,
  toPayoutScheduleDto,
  updatePayoutScheduleBodySchema,
  updatePayoutScheduleResponseSchema,
} from "../payout-schedule.schemas";

describe("updatePayoutScheduleBodySchema", () => {
  const ok = (value: unknown) =>
    updatePayoutScheduleBodySchema.safeParse(value).success;

  it("accepts daily, one weekday, or one day of the month", () => {
    expect(ok({ interval: "daily" })).toBe(true);
    expect(ok({ interval: "weekly", weeklyDay: "monday" })).toBe(true);
    expect(ok({ interval: "weekly", weeklyDay: "sunday" })).toBe(true);
    expect(ok({ interval: "monthly", monthlyDay: 1 })).toBe(true);
    expect(ok({ interval: "monthly", monthlyDay: 31 })).toBe(true);
  });

  it("never accepts manual: nothing in EventSphere could ever send such a payout", () => {
    expect(ok({ interval: "manual" })).toBe(false);
  });

  it("needs the day that its interval names", () => {
    expect(ok({ interval: "weekly" })).toBe(false);
    expect(ok({ interval: "monthly" })).toBe(false);
  });

  it("rejects a day that does not exist", () => {
    expect(ok({ interval: "weekly", weeklyDay: "Friday" })).toBe(false);
    expect(ok({ interval: "weekly", weeklyDay: "someday" })).toBe(false);
    expect(ok({ interval: "monthly", monthlyDay: 0 })).toBe(false);
    expect(ok({ interval: "monthly", monthlyDay: 32 })).toBe(false);
    expect(ok({ interval: "monthly", monthlyDay: 1.5 })).toBe(false);
    expect(ok({ interval: "monthly", monthlyDay: "5" })).toBe(false);
  });

  it("rejects any field it does not know, an account id above all", () => {
    expect(ok({ interval: "daily", stripeAccount: "acct_x" })).toBe(false);
    expect(ok({ interval: "daily", monthlyDay: 5 })).toBe(false);
    expect(ok({ interval: "weekly", weeklyDay: "friday", monthlyDay: 5 })).toBe(
      false,
    );
  });
});

describe("toPayoutScheduleDto", () => {
  it("keeps the first day of the interval that applies and drops the other", () => {
    expect(
      toPayoutScheduleDto({
        interval: "weekly",
        weeklyDays: ["friday", "monday"],
        monthlyDays: [3],
      }),
    ).toEqual({ interval: "weekly", weeklyDay: "friday", monthlyDay: null });
    expect(
      toPayoutScheduleDto({
        interval: "monthly",
        weeklyDays: ["friday"],
        monthlyDays: [5, 20],
      }),
    ).toEqual({ interval: "monthly", weeklyDay: null, monthlyDay: 5 });
  });

  it("has no days for daily or manual", () => {
    expect(
      toPayoutScheduleDto({
        interval: "daily",
        weeklyDays: [],
        monthlyDays: [],
      }),
    ).toEqual({ interval: "daily", weeklyDay: null, monthlyDay: null });
    expect(
      toPayoutScheduleDto({
        interval: "manual",
        weeklyDays: [],
        monthlyDays: [],
      }),
    ).toEqual({ interval: "manual", weeklyDay: null, monthlyDay: null });
  });

  it("is null, not a guess, for no schedule or an interval we do not know", () => {
    expect(toPayoutScheduleDto(null)).toBeNull();
    expect(
      toPayoutScheduleDto({ interval: null, weeklyDays: [], monthlyDays: [] }),
    ).toBeNull();
    expect(
      toPayoutScheduleDto({
        interval: "hourly",
        weeklyDays: [],
        monthlyDays: [],
      }),
    ).toBeNull();
  });

  it("gives a weekly schedule with a day we do not know no day, not a wrong one", () => {
    expect(
      toPayoutScheduleDto({
        interval: "weekly",
        weeklyDays: ["someday"],
        monthlyDays: [],
      }),
    ).toEqual({ interval: "weekly", weeklyDay: null, monthlyDay: null });
  });
});

describe("the response shapes", () => {
  it("accepts a schedule and its words, or neither", () => {
    expect(
      updatePayoutScheduleResponseSchema.safeParse({
        schedule: { interval: "daily", weeklyDay: null, monthlyDay: null },
        scheduleLabel: "Daily",
      }).success,
    ).toBe(true);
    expect(
      updatePayoutScheduleResponseSchema.safeParse({
        schedule: null,
        scheduleLabel: null,
      }).success,
    ).toBe(true);
  });

  it("accepts manual when READING a schedule (Stripe can have it), never anything else", () => {
    expect(
      payoutScheduleDtoSchema.safeParse({
        interval: "manual",
        weeklyDay: null,
        monthlyDay: null,
      }).success,
    ).toBe(true);
    expect(
      payoutScheduleDtoSchema.safeParse({
        interval: "hourly",
        weeklyDay: null,
        monthlyDay: null,
      }).success,
    ).toBe(false);
  });
});
