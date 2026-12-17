/** Page paths of the registrations feature, so a route is renamed in one place. */
export const REGISTRATION_ROUTES = {
  /** The signed-in attendee's tickets: every event they registered for (route 4). */
  myTickets: "/my-tickets",
  /**
   * The public events list and one event's page. They belong to the events feature
   * (EVENT_ROUTES.browse, publicEventHref), which imports this feature, so they are repeated
   * here; a test in the events feature checks they are the same.
   */
  browseEvents: "/events",
} as const;

/**
 * The page of ONE ticket: /my-tickets/[eventId]. It shows the QR code and the code directly, so a
 * notification or a "your ticket is ready" screen can open it without the list. It lives under
 * `REGISTRATION_ROUTES.myTickets`, and the payments feature builds the same link from the
 * `myTicketsHref` it is given (it cannot import this feature: this one imports payments), so a
 * test checks they stay the same.
 */
export function myTicketPath(eventId: string): string {
  return `${REGISTRATION_ROUTES.myTickets}/${eventId}`;
}

/** One event's public page, by its link: /events/[slug]. */
export function publicEventPath(slug: string): string {
  return `${REGISTRATION_ROUTES.browseEvents}/${slug}`;
}
