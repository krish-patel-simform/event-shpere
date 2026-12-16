import { z } from "zod";

//* The attendee's dashboard KPI cards, in ONE request. Every number is about the signed-in user's
// OWN registrations, seats and votes: the server takes the user from the login (never from the URL
// or a query), so nobody can read another person's figures. The next event, "My events" and the
// ticket list reuse GET /api/me/registrations, and today's schedule reuses GET /api/me/agenda, so
// they have no schema here.

const count = () => z.number().int().min(0);

//* GET /api/me/dashboard/kpis

export const attendeeKpisSchema = z.object({
  /** Events the user holds a ticket for that are published and not over yet. */
  upcomingEvents: count(),
  /**
   * Seats the user holds in sessions of their current and upcoming events (an event that has not
   * ended), including sessions already over in an event that is still running. A seat held while
   * a payment is pending is not counted, nor is a cancelled session.
   */
  sessionsBooked: count(),
  /** Different polls the user has voted in, ever (a multiple-choice vote counts once). */
  pollsVoted: count(),
});
export type AttendeeKpisDto = z.infer<typeof attendeeKpisSchema>;
