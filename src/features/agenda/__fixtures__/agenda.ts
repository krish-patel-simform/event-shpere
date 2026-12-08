import type { AgendaSession } from "../types/agenda.types";

// Data only the tests use. Times are written as India time (the agenda shows IST) and stored as
// the instant they are.

/** "2026-12-09", "09:30" -> the ISO instant of 09:30 IST that day. */
export function ist(date: string, clock: string): string {
  return new Date(`${date}T${clock}:00.000+05:30`).toISOString();
}

export function session(
  id: string,
  from: string,
  to: string,
  extra: Partial<AgendaSession> = {},
): AgendaSession {
  return {
    id,
    eventId: "event-1",
    eventTitle: "Product Engineering Summit 2026",
    eventRegistered: true,
    eventEnded: false,
    title: `Session ${id}`,
    startsAt: ist("2026-12-09", from),
    endsAt: ist("2026-12-09", to),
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

/** The "now" of the page tests: the Monday before the sample week. */
export const NOW = ist("2026-12-07", "09:00");

const day = (date: string, from: string, to: string) => ({
  startsAt: ist(date, from),
  endsAt: ist(date, to),
});

/**
 * A realistic agenda for the page tests, in agenda order. Wed 9 Dec: a keynote with a seat, a
 * clash at 11:30 (the talk is the first choice, the other the backup), a workshop with a seat, a
 * last talk. Every session has a booked seat (only those can be changed) except Thu 10 Dec's
 * panel, whose seat is gone. Sat 19 Dec: a session of another event.
 */
export const agendaSessions: AgendaSession[] = [
  session("keynote", "09:30", "10:30", {
    title: "Opening Keynote: The State of Product Engineering",
    format: "Keynote",
    hall: "Main Hall",
    seat: "booked",
    speakers: ["Meera Joshi"],
    href: "/events/summit/sessions/keynote",
  }),
  session("a11y", "11:30", "12:15", {
    title: "Designing Accessible Data Tables",
    seat: "booked",
    speakers: ["Meera Joshi"],
    href: "/events/summit/sessions/a11y",
  }),
  session("edge", "11:30", "12:30", {
    title: "Edge Rendering Explained",
    seat: "booked",
    hall: "Hall B",
    speakers: ["Vikram Mehta"],
  }),
  session("typesafe", "14:00", "16:00", {
    title: "Hands-on: Type-safe APIs with TypeScript and Zod",
    format: "Workshop",
    hall: "Lab 3",
    seat: "booked",
  }),
  session("mfe", "16:30", "17:15", {
    title: "Micro-frontends in Practice",
    seat: "booked",
    hall: "Hall B",
    href: "/events/summit/sessions/mfe",
  }),
  {
    ...session("platform", "11:00", "12:00", {
      title: "Platform Teams at Scale",
      format: "Panel",
      hall: "Main Hall",
      seat: "open",
      href: "/events/summit/sessions/platform",
    }),
    ...day("2026-12-10", "11:00", "12:00"),
  },
  {
    ...session("tokens", "10:00", "10:45", {
      eventId: "event-2",
      eventTitle: "Design Systems Engineering Day",
      title: "Design Tokens Across Platforms",
      seat: "booked",
      hall: "Studio 1",
    }),
    ...day("2026-12-19", "10:00", "10:45"),
  },
];
