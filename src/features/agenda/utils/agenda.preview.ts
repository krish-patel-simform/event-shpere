import type { AgendaEvent, AgendaSession } from "../types/agenda.types";
import { addToOrder } from "./agenda-plan";

// Static only: the "Preview" picker on My agenda lets a reviewer see each state of the page
// before the API exists. Removed when the screen is wired to the API.

export const AGENDA_PREVIEW_LABELS = {
  agenda: "My agenda (sample)",
  empty: "Empty agenda",
  loading: "Loading",
  error: "Could not load",
  guest: "Signed out",
  notRegistered: "Not registered for the event",
  noEvents: "Registered for no event",
  offline: "Offline",
  ended: "Event has ended",
  changes: "Organiser changed things",
} as const;

export type AgendaPreview = keyof typeof AGENDA_PREVIEW_LABELS;

type PreviewData = {
  events: AgendaEvent[];
  sessions: AgendaSession[];
  order: string[];
  now: string;
};

/** The sample data as each preview needs it. The page reads the loading, error and guest ones itself. */
export function applyPreview(
  preview: AgendaPreview,
  data: PreviewData,
): PreviewData {
  switch (preview) {
    case "empty":
      return { ...data, order: [] };
    case "noEvents":
      return { ...data, events: [] };
    case "notRegistered":
      return {
        ...data,
        events: data.events.map((event, index) =>
          index === 0 ? { ...event, registered: false } : event,
        ),
        // A seat cannot be held without a ticket.
        sessions: data.sessions.map((session) =>
          session.seat === "booked" ? { ...session, seat: "open" } : session,
        ),
      };
    case "ended":
      return {
        ...data,
        now: "2026-12-12T09:00:00.000Z",
        // Checked in at the door.
        sessions: data.sessions.map((session) =>
          session.seat === "booked" ? { ...session, attended: true } : session,
        ),
      };
    case "changes":
      return {
        ...data,
        order: addToOrder(data.order, "rsc"),
        sessions: data.sessions.map((session) => {
          if (session.id === "a11y") {
            return {
              ...session,
              startsAt: "2026-12-09T12:00:00.000Z",
              endsAt: "2026-12-09T12:45:00.000Z",
              previous: {
                startsAt: session.startsAt,
                endsAt: session.endsAt,
              },
            };
          }
          if (session.id === "typesafe") {
            return { ...session, cancelled: true };
          }
          return session;
        }),
      };
    default:
      return data;
  }
}
