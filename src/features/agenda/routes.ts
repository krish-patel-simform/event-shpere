/** Page paths of the agenda feature, so a route is renamed in one place (like USER_ROUTES). */
export const AGENDA_ROUTES = {
  /** The personal agenda of the signed-in attendee or speaker. */
  mine: "/my-agenda",
  /** Pick sessions from the events the person is registered for and add them to the agenda. */
  build: "/my-agenda/build",
} as const;
