import type { AgendaItemDto } from "../../agenda";
import type { GoogleEventBody } from "../server/google-calendar.client";

/** The part of an agenda item an event is made from. */
export type CalendarSession = Pick<
  AgendaItemDto,
  | "id"
  | "title"
  | "eventTitle"
  | "type"
  | "mode"
  | "startsAt"
  | "endsAt"
  | "hall"
  | "speakers"
>;

/**
 * Where the session happens, for Google's "location" line: "Hall A, Venue name, Address, City".
 * An online session has none ("Online"); a place we do not know gives no location at all.
 */
export function locationText(
  session: Pick<CalendarSession, "mode" | "hall">,
  venue: string | null,
): string | undefined {
  if (session.mode === "online") return "Online";
  const parts = [session.hall, venue].filter((part): part is string =>
    Boolean(part),
  );
  return parts.length > 0 ? parts.join(", ") : undefined;
}

/** A first letter in capitals: "workshop" becomes "Workshop". */
const capitalise = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);

/** One agenda session as the event Google stores. Pure: no clock, no network. */
export function toGoogleEvent(
  session: CalendarSession,
  venue: string | null,
): GoogleEventBody {
  const kind = [
    capitalise(session.type),
    session.speakers.length > 0 ? `with ${session.speakers.join(", ")}` : null,
  ]
    .filter(Boolean)
    .join(" ");
  const location = locationText(session, venue);
  return {
    summary: session.title,
    ...(location && { location }),
    description: `${session.eventTitle}\n${kind}\nAdded from your EventSphere agenda`,
    start: { dateTime: session.startsAt },
    end: { dateTime: session.endsAt },
    extendedProperties: { private: { eventsphereSessionId: session.id } },
  };
}
