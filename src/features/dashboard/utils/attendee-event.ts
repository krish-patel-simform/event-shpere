import { zonedDayKey } from "@/src/core/format/format-zoned";
import type { MyTicketDto } from "@/src/features/registrations";

// Rules of the attendee home as pure functions, tested without a component. The tickets come from
// GET /api/me/registrations?when=upcoming: events that have not ended, soonest first.

const DAY_MS = 86_400_000;

/** A ticket that is on, for an event that is going ahead (not a ticket the user cancelled, not one still waiting for a payment). */
function isLiveTicket(ticket: MyTicketDto): boolean {
  return (
    ticket.registration.status === "registered" &&
    ticket.event.status === "published"
  );
}

/** True while the event is running: it has started and not ended. */
export function isHappeningNow(
  event: Pick<MyTicketDto["event"], "startAt" | "endAt">,
  now: string,
): boolean {
  const at = new Date(now).getTime();
  return (
    new Date(event.startAt).getTime() <= at &&
    at < new Date(event.endAt).getTime()
  );
}

/**
 * The event the banner shows: the one running right now, else the next one to start. The list is
 * soonest first and holds only events that have not ended, so the first usable ticket is both: a
 * running event started before any event still to come. null when there is none.
 */
export function currentOrNextTicket(
  tickets: readonly MyTicketDto[],
  now: string,
): MyTicketDto | null {
  const at = new Date(now).getTime();
  return (
    tickets.find(
      (ticket) =>
        isLiveTicket(ticket) && new Date(ticket.event.endAt).getTime() > at,
    ) ?? null
  );
}

/**
 * The tickets "My events" lists: the ones that are on, and those for an event the organizer
 * cancelled (shown as cancelled, so the user is not left wondering). A ticket the user cancelled
 * themself is not listed. At most `limit`, in the order given.
 */
export function eventsToList(
  tickets: readonly MyTicketDto[],
  limit: number,
): MyTicketDto[] {
  return tickets
    .filter(
      (ticket) =>
        isLiveTicket(ticket) ||
        (ticket.event.status === "cancelled" &&
          ticket.registration.status !== "pending_payment"),
    )
    .slice(0, limit);
}

/** The calendar days from one day key to another ("2026-12-03" → "2026-12-05" is 2). */
function daysBetween(fromKey: string, toKey: string): number {
  return Math.round((Date.parse(toKey) - Date.parse(fromKey)) / DAY_MS);
}

/**
 * Which day of the event `now` falls on, in the event's own zone: { day: 2, total: 3 } for the
 * second day of a three-day event. The day is kept between 1 and `total`.
 */
export function eventDayProgress(
  event: Pick<MyTicketDto["event"], "startAt" | "endAt" | "timezone">,
  now: string,
): { day: number; total: number } {
  const first = zonedDayKey(event.startAt, event.timezone);
  const last = zonedDayKey(event.endAt, event.timezone);
  const today = zonedDayKey(now, event.timezone);
  const total = daysBetween(first, last) + 1;
  const day = daysBetween(first, today) + 1;
  return { day: Math.min(total, Math.max(1, day)), total };
}
