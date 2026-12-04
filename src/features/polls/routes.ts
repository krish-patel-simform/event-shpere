/** Page paths of the polls feature, so a route is renamed in one place (like USER_ROUTES). */
export const POLL_ROUTES = {
  /** The organizer's polls overview: the sessions of their own events. */
  organizer: "/organizer/polls",
  /** The admin's polls overview: every event on the platform. */
  admin: "/admin/polls",
  /** The attendee's live polls: the sessions they booked a seat in. */
  attendee: "/live-polls",
} as const;

/**
 * The address of a session page opened on its Polls tab: where a row of a polls overview leads. The
 * session pages belong to the sessions feature, which itself uses polls, so these two paths are
 * written here and a test checks them against the sessions feature's own route helpers.
 * An organizer or an admin reaches a session through its event. (A speaker has no polls overview:
 * they open the Polls tab from their own session page.)
 */
export function sessionPollsHref(eventId: string, sessionId: string): string {
  return `/organizer/events/${eventId}/sessions/${sessionId}?tab=polls`;
}

/** One poll for an attendee: the answer box while it is open, the results after. `id` = polls.id. */
export function attendeePollHref(id: string): string {
  return `${POLL_ROUTES.attendee}/${id}`;
}
