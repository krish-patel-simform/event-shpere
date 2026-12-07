import "server-only";
import type {
  AgendaItemDto,
  AgendaSessionDto,
  PlannableSessionDto,
  SeatStateDto,
} from "../schemas/agenda.schemas";
import type { AgendaSessionRow } from "./agenda.repository";

// Rows to DTOs. A DTO is what the client may see: no user ids, no booking ids, no counts of other
// people's seats beyond "full". Nothing here reads the database or the clock (the caller passes
// `now`), so every rule is a plain function that is easy to test.

/**
 * The person's seat in a session, apart from the agenda:
 * - none: the session needs no seat;
 * - booked: they hold one;
 * - full: a seat is needed, every seat of the hall is taken;
 * - open: a seat is needed and the person has none (an online session has no hall and no limit).
 */
export function seatStateOf(row: AgendaSessionRow): SeatStateDto {
  if (!row.requiresRegistration) return "none";
  if (row.myBooked) return "booked";
  if (row.hallCapacity !== null && row.bookedCount >= row.hallCapacity) {
    return "full";
  }
  return "open";
}

/** A session of a cancelled event is cancelled too: the person sees one state, not two. */
export function isCancelled(row: AgendaSessionRow): boolean {
  return row.sessionStatus === "cancelled" || row.eventStatus === "cancelled";
}

export function isEventEnded(row: AgendaSessionRow, now: Date): boolean {
  return now.getTime() > row.eventEndAt.getTime();
}

export function toAgendaSessionDto(
  row: AgendaSessionRow,
  now: Date,
): AgendaSessionDto {
  // A session in a list has been placed: a missing time is a broken row, not something to show.
  if (!row.startAt || !row.endAt) {
    throw new Error(`Session ${row.sessionId} has no start or end time`);
  }
  return {
    id: row.sessionId,
    eventId: row.eventId,
    eventSlug: row.eventSlug,
    eventTitle: row.eventTitle,
    title: row.title,
    type: row.type,
    mode: row.mode,
    startsAt: row.startAt.toISOString(),
    endsAt: row.endAt.toISOString(),
    hall: row.hallName,
    speakers: row.speakers,
    seat: seatStateOf(row),
    capacity: row.hallCapacity,
    cancelled: isCancelled(row),
    eventRegistered: row.eventRegistered,
    eventEnded: isEventEnded(row, now),
  };
}

export function toAgendaItemDto(
  row: AgendaSessionRow,
  now: Date,
): AgendaItemDto {
  if (!row.addedAt) {
    throw new Error(`Session ${row.sessionId} is not an agenda row`);
  }
  return {
    ...toAgendaSessionDto(row, now),
    position: row.position,
    addedAt: row.addedAt.toISOString(),
  };
}

export function toPlannableSessionDto(
  row: AgendaSessionRow,
  now: Date,
): PlannableSessionDto {
  return { ...toAgendaSessionDto(row, now), inAgenda: row.inAgenda };
}
