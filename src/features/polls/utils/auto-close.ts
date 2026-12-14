import {
  toZonedLocalInput,
  zonedLocalToDate,
} from "@/src/core/format/zoned-local";
import type { PollClosing } from "../schemas/poll.schemas";

// "Close automatically": what the person picks when they open a poll, and what it turns into in
// POST /polls/:id/open: a preset is sent as a LENGTH (`closesInMinutes`, the server adds it to its
// own clock, so a wrong device clock cannot make it past), a typed time as `closedAt`. The server
// checks that a typed time is after now and has the last word; this only stops the request early.

export const AUTO_CLOSE_CHOICES = [
  { value: "never", label: "Never, I will close it myself" },
  { value: "5", label: "After 5 minutes" },
  { value: "10", label: "After 10 minutes" },
  { value: "15", label: "After 15 minutes" },
  { value: "30", label: "After 30 minutes" },
  { value: "60", label: "After 1 hour" },
  { value: "custom", label: "At a set time" },
] as const;

export type AutoCloseChoice = (typeof AUTO_CLOSE_CHOICES)[number]["value"];

/** The field's value: the choice, and the typed time when the choice is "At a set time". */
export type AutoCloseValue = {
  choice: AutoCloseChoice;
  /** A datetime-local text ("2026-12-10T14:05") on the clock of the session's zone. */
  at: string;
};

export const NO_AUTO_CLOSE: AutoCloseValue = { choice: "never", at: "" };

export const CLOSING_TIME_REQUIRED = "Choose when the poll closes";
export const CLOSING_TIME_INVALID = "Choose a valid date and time";
export const CLOSING_TIME_PAST = "Choose a time after now";

/**
 * The earliest time the "At a set time" input accepts: the start of the next whole minute (the
 * input has no seconds), on the session's clock. Anything the input lets through is after now.
 */
export function earliestClosingInput(now: Date, timeZone: string): string {
  const nextMinute = Math.floor(now.getTime() / 60_000) * 60_000 + 60_000;
  return toZonedLocalInput(new Date(nextMinute), timeZone);
}

/**
 * What a choice means when the poll opens, or the reason it has none. "Never" is a valid answer
 * with no closing. A preset is only a length (no clock is read here, so it is never in the past);
 * a typed time is checked against `now`, because it can have passed while the form was open.
 */
export function resolveAutoClose(
  value: AutoCloseValue,
  timeZone: string,
  now: Date = new Date(),
): { closing: PollClosing | null; error: string | null } {
  if (value.choice === "never") return { closing: null, error: null };

  if (value.choice !== "custom") {
    return {
      closing: { closesInMinutes: Number(value.choice) },
      error: null,
    };
  }

  if (value.at.trim() === "") {
    return { closing: null, error: CLOSING_TIME_REQUIRED };
  }
  const closesAt = zonedLocalToDate(value.at, timeZone);
  if (!closesAt) return { closing: null, error: CLOSING_TIME_INVALID };
  if (closesAt.getTime() <= now.getTime()) {
    return { closing: null, error: CLOSING_TIME_PAST };
  }
  return { closing: { closedAt: closesAt.toISOString() }, error: null };
}
