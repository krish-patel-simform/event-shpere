import type { AgendaSession } from "../types/agenda.types";

// Data only the tests use (the screens' own sample data is in utils/agenda.sample.ts).

export function session(
  id: string,
  from: string,
  to: string,
  extra: Partial<AgendaSession> = {},
): AgendaSession {
  return {
    id,
    eventId: "event-1",
    title: `Session ${id}`,
    startsAt: `2026-12-09T${from}:00.000Z`,
    endsAt: `2026-12-09T${to}:00.000Z`,
    hall: "Hall A",
    format: "Talk",
    speakers: [],
    seat: "none",
    cancelled: false,
    ...extra,
  };
}

/** 09:00-10:00, then A and B overlap (11:00-12:00 and 11:30-12:30), then C 14:00-15:00. */
export const morning = session("morning", "09:00", "10:00");
export const clashA = session("a", "11:00", "12:00");
export const clashB = session("b", "11:30", "12:30");
export const afternoon = session("c", "14:00", "15:00");
export const allSessions = [morning, clashA, clashB, afternoon];
