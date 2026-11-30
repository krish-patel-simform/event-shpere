import {
  formatZonedDateTime,
  zonedParts,
  zoneLabel,
} from "@/src/core/format/format-zoned";
import type {
  PlatformFeeDto,
  PlatformFeeStatus,
} from "../schemas/platform-fee.schemas";

/** The fee is set and shown in India Standard Time, the zone every event of this POC uses. */
export const FEE_TIME_ZONE = "Asia/Kolkata";
export const FEE_ZONE_LABEL = zoneLabel(FEE_TIME_ZONE);

/** The ticket price the "preview" and the explanation card work out an example for. */
export const EXAMPLE_TICKET_CENTS = 150_000;

/** "Thu 1 Jan 2027, 00:00" in IST (add FEE_ZONE_LABEL where the zone must be said). */
export function formatFeeStart(iso: string): string {
  return formatZonedDateTime(iso, FEE_TIME_ZONE);
}

/** "1 Sep 2026": just the day, for "since …". */
export function formatFeeDay(iso: string): string {
  const p = zonedParts(iso, FEE_TIME_ZONE);
  return `${p.day} ${p.month} ${p.year}`;
}

/** "23 Nov 2026, 11:42": when a row was recorded. */
export function formatFeeRecorded(iso: string): string {
  const p = zonedParts(iso, FEE_TIME_ZONE);
  return `${p.day} ${p.month} ${p.year}, ${p.hour}:${p.minute}`;
}

/** The change that will happen first: the scheduled row with the earliest start, or null. */
export function findNextChange(
  history: readonly PlatformFeeDto[],
): PlatformFeeDto | null {
  const [firstScheduled, ...otherScheduled] = history.filter(
    (fee) => fee.status === "scheduled",
  );
  if (!firstScheduled) return null;
  // The first row is the explicit starting value, so the reduce can never run on an empty list.
  return otherScheduled.reduce(
    (first, fee) => (fee.effectiveFrom < first.effectiveFrom ? fee : first),
    firstScheduled,
  );
}

export const STATUS_BADGE: Record<
  PlatformFeeStatus,
  { label: string; tone: "success" | "brand" | "neutral" }
> = {
  current: { label: "Current", tone: "success" },
  scheduled: { label: "Scheduled", tone: "brand" },
  past: { label: "Past", tone: "neutral" },
};

/** What an example ticket costs and who gets what, for a fee of `feeCents`. */
export function previewSplit(ticketCents: number, feeCents: number) {
  return {
    attendeePays: ticketCents + feeCents,
    organizerReceives: ticketCents,
    platformKeeps: feeCents,
  };
}
