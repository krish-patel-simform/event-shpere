import { z } from "zod";
import { WEEKDAYS, type PayoutScheduleView } from "./payout-schedule-label";

// How often Stripe pays a balance out to a bank: what the browser sees, and what it may ask for.
// Shared by the organizer's and the admin's payout-interval screens, so the rules are written once.
// Client-safe: no Stripe SDK here, only Zod.

/** Stripe's four intervals. We only ever READ `manual`; nobody can switch to it (see below). */
export const PAYOUT_INTERVALS = [
  "manual",
  "daily",
  "weekly",
  "monthly",
] as const;

export const weekdaySchema = z.enum(WEEKDAYS);
export const monthDaySchema = z.number().int().min(1).max(31);

/**
 * The schedule as the form needs it: ONE weekday or ONE day of the month (Stripe allows several,
 * we offer one: simpler to say and to read back). Null for the day that does not apply.
 */
export const payoutScheduleDtoSchema = z.object({
  interval: z.enum(PAYOUT_INTERVALS),
  weeklyDay: weekdaySchema.nullable(),
  monthlyDay: monthDaySchema.nullable(),
});
export type PayoutScheduleDto = z.infer<typeof payoutScheduleDtoSchema>;

/**
 * The request body of "change my payout interval". `manual` is NOT allowed on purpose: with manual
 * payouts money only leaves when someone creates a payout, and EventSphere has no screen for that,
 * so the money would sit in the balance for ever. Each interval carries only its own day: a weekly
 * schedule with a day of the month is rejected, never silently half-used.
 */
export const updatePayoutScheduleBodySchema = z.discriminatedUnion("interval", [
  z.strictObject({ interval: z.literal("daily") }),
  z.strictObject({ interval: z.literal("weekly"), weeklyDay: weekdaySchema }),
  z.strictObject({
    interval: z.literal("monthly"),
    monthlyDay: monthDaySchema,
  }),
]);
export type UpdatePayoutScheduleBody = z.infer<
  typeof updatePayoutScheduleBodySchema
>;

/** What Stripe now says, after the change: the schedule and the same words the screens show. */
export const updatePayoutScheduleResponseSchema = z.object({
  schedule: payoutScheduleDtoSchema.nullable(),
  scheduleLabel: z.string().nullable(),
});
export type UpdatePayoutScheduleResponse = z.infer<
  typeof updatePayoutScheduleResponseSchema
>;

/**
 * Stripe's schedule (arrays of days) as the form's schedule (one day). An interval we do not know
 * gives null: the form then starts from "Daily" rather than from something wrong.
 */
export function toPayoutScheduleDto(
  view: PayoutScheduleView | null,
): PayoutScheduleDto | null {
  if (!view) return null;
  const interval = PAYOUT_INTERVALS.find((known) => known === view.interval);
  if (!interval) return null;
  const weeklyDay = weekdaySchema.safeParse(view.weeklyDays[0]);
  const monthlyDay = monthDaySchema.safeParse(view.monthlyDays[0]);
  return {
    interval,
    weeklyDay:
      interval === "weekly" && weeklyDay.success ? weeklyDay.data : null,
    monthlyDay:
      interval === "monthly" && monthlyDay.success ? monthlyDay.data : null,
  };
}
