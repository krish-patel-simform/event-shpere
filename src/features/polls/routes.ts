/** Page paths of the polls feature, so a route is renamed in one place (like USER_ROUTES). */
export const POLL_ROUTES = {
  /** The organizer's polls overview: the sessions of their own events. */
  organizer: "/organizer/polls",
  /** The admin's polls overview: every event on the platform. */
  admin: "/admin/polls",
  /** The speaker's polls overview: the sessions they present. */
  speaker: "/speaker/polls",
  /** The attendee's live polls: the sessions they booked a seat in. */
  attendee: "/live-polls",
} as const;

/**
 * The address of a session page opened on its Polls tab: where a row of a polls overview leads. The
 * session pages belong to the sessions feature, which itself uses polls, so these two paths are
 * written here and a test checks them against the sessions feature's own route helpers.
 * An organizer or an admin reaches a session through its event.
 */
export function sessionPollsHref(eventId: string, sessionId: string): string {
  return `/organizer/events/${eventId}/sessions/${sessionId}?tab=polls`;
}

/** A speaker's own session page (My sessions → a session) opened on its Polls tab. */
export function speakerSessionPollsHref(sessionId: string): string {
  return `/speaker/sessions/${sessionId}?tab=polls`;
}

/**
 * Where a row of the polls overview leads, by who is looking: a speaker has their own session
 * page, an organizer and an admin reach the session through its event.
 */
export function overviewSessionHref(
  role: "organizer" | "admin" | "speaker",
  eventId: string,
  sessionId: string,
): string {
  return role === "speaker"
    ? speakerSessionPollsHref(sessionId)
    : sessionPollsHref(eventId, sessionId);
}

/** One poll for an attendee: the answer box while it is open, the results after. `id` = polls.id. */
export function attendeePollHref(id: string): string {
  return `${POLL_ROUTES.attendee}/${id}`;
}
