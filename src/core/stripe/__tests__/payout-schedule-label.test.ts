import { payoutScheduleLabel } from "../payout-schedule-label";

const schedule = (
  interval: string | null,
  weeklyDays: string[] = [],
  monthlyDays: number[] = [],
) => ({ interval, weeklyDays, monthlyDays });

describe("payoutScheduleLabel", () => {
  it("says nothing when Stripe gave no schedule or one we do not know", () => {
    expect(payoutScheduleLabel(null)).toBeNull();
    expect(payoutScheduleLabel(schedule(null))).toBeNull();
    expect(payoutScheduleLabel(schedule("hourly"))).toBeNull();
  });

  it("names daily and manual payouts", () => {
    expect(payoutScheduleLabel(schedule("daily"))).toBe("Daily");
    expect(payoutScheduleLabel(schedule("manual"))).toBe("Manual payouts");
  });

  it("names the weekly days in week order, however Stripe lists them", () => {
    expect(payoutScheduleLabel(schedule("weekly", ["friday"]))).toBe(
      "Weekly on Fridays",
    );
    expect(payoutScheduleLabel(schedule("weekly", ["friday", "monday"]))).toBe(
      "Weekly on Mondays and Fridays",
    );
    expect(
      payoutScheduleLabel(
        schedule("weekly", ["friday", "wednesday", "monday"]),
      ),
    ).toBe("Weekly on Mondays, Wednesdays and Fridays");
  });

  it("says just Weekly when Stripe named no day", () => {
    expect(payoutScheduleLabel(schedule("weekly"))).toBe("Weekly");
  });

  it("names the monthly days with their endings", () => {
    expect(payoutScheduleLabel(schedule("monthly", [], [5]))).toBe(
      "Monthly on the 5th",
    );
    expect(payoutScheduleLabel(schedule("monthly", [], [22, 1]))).toBe(
      "Monthly on the 1st and 22nd",
    );
    expect(payoutScheduleLabel(schedule("monthly", [], [2, 3, 11, 12]))).toBe(
      "Monthly on the 2nd, 3rd, 11th and 12th",
    );
  });

  it("says just Monthly when Stripe named no day", () => {
    expect(payoutScheduleLabel(schedule("monthly"))).toBe("Monthly");
  });
});
