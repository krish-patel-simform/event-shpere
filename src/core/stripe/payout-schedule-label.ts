// Turns Stripe's payout schedule (Balance Settings: payments.payouts.schedule) into the words the
// organizer reads. Pure, so every case is tested alone. A schedule we do not recognise gives null:
// the screen then says nothing about timing rather than guessing.

/** What we keep of Stripe's schedule: the interval and the days it names. */
export type PayoutScheduleView = {
  interval: string | null;
  /** Only for `weekly`: "monday", "friday", ... */
  weeklyDays: readonly string[];
  /** Only for `monthly`: 1 to 31. */
  monthlyDays: readonly number[];
};

export const WEEKDAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

const capitalise = (word: string) =>
  `${word.charAt(0).toUpperCase()}${word.slice(1)}`;

/** "Fridays", "Mondays and Fridays", "Mondays, Wednesdays and Fridays", in week order. */
function listOf(words: readonly string[]): string {
  if (words.length <= 1) return words[0] ?? "";
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

/** 1 -> "1st", 2 -> "2nd", 3 -> "3rd", 11 -> "11th", 22 -> "22nd". */
function ordinal(day: number): string {
  const lastTwo = day % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

export function payoutScheduleLabel(
  schedule: PayoutScheduleView | null,
): string | null {
  if (!schedule) return null;
  switch (schedule.interval) {
    case "daily":
      return "Daily";
    case "manual":
      return "Manual payouts";
    case "weekly": {
      const days = WEEKDAYS.filter((day) => schedule.weeklyDays.includes(day));
      return days.length === 0
        ? "Weekly"
        : `Weekly on ${listOf(days.map((day) => `${capitalise(day)}s`))}`;
    }
    case "monthly": {
      const days = [...schedule.monthlyDays].sort((a, b) => a - b);
      return days.length === 0
        ? "Monthly"
        : `Monthly on the ${listOf(days.map(ordinal))}`;
    }
    default:
      return null;
  }
}
