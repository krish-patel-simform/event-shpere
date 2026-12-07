// Shapes of the personal agenda screens. UI only for now: there is no agenda API yet, so these are
// plain types for the sample data, not DTOs from a Zod schema. They are written so the later DTOs
// can have the same fields.

export type SessionFormat = "Keynote" | "Talk" | "Workshop" | "Panel";

/**
 * The person's seat in a session (booking is separate from the agenda):
 * - `none`: the session needs no seat ("No seat needed").
 * - `open`: a seat is needed and the person has none yet ("Seat required").
 * - `booked`: the person holds a seat.
 * - `full`: a seat is needed and every seat is taken.
 */
export type SeatState = "none" | "open" | "booked" | "full";

/** An event the person is registered for, or could register for. */
export type AgendaEvent = {
  id: string;
  title: string;
  /** ISO, UTC: the first moment of the first day. */
  startsAt: string;
  /** ISO, UTC: the last moment of the last day. */
  endsAt: string;
  venue: string;
  /** The person holds a ticket. Seats can only be booked for a registered event. */
  registered: boolean;
};

export type AgendaSession = {
  id: string;
  eventId: string;
  title: string;
  /** ISO, UTC. */
  startsAt: string;
  /** ISO, UTC. */
  endsAt: string;
  /** A hall or room; null when there is none to show. */
  hall: string | null;
  format: SessionFormat;
  /** Names of the people speaking. */
  speakers: string[];
  seat: SeatState;
  /** Seats the hall holds, shown when the session is full. */
  capacity?: number;
  /** The organiser cancelled it. It stays in the agenda but is left out of every count. */
  cancelled: boolean;
  /** The organiser moved it: the times it had before the change. */
  previous?: { startsAt: string; endsAt: string };
  /** The person was checked in (only for a session that is over). */
  attended?: boolean;
  /** The session's own page. Without it the title is plain text. */
  href?: string;
};

/**
 * Pages the agenda links to. The app page passes them, because those pages belong to other
 * features that already import this one (so this feature cannot import them back).
 */
export type AgendaLinks = {
  /** My tickets. */
  tickets: string;
  /** The public events list: register for an event, or find one. */
  browseEvents: string;
  signIn: string;
  signUp: string;
};

/** One line of a day in the agenda. */
export type AgendaBlock =
  | { kind: "session"; session: AgendaSession }
  | {
      kind: "clash";
      /** In the person's order: the first is the first choice, the others are backups. */
      sessions: AgendaSession[];
      startsAt: string;
      endsAt: string;
    }
  | { kind: "gap"; startsAt: string; endsAt: string; minutes: number };

export type AgendaStats = {
  /** Every session in the plan that is not cancelled, backups included. */
  planned: number;
  /** Minutes of the first choices only: a backup is not attended. */
  plannedMinutes: number;
  seatsBooked: number;
  /** Sessions in the plan that still need a seat the person has not booked. */
  seatsToBook: number;
  /** Groups of overlapping sessions. */
  clashes: number;
};
