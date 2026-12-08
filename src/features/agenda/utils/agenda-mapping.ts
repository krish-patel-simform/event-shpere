import type {
  AgendaItemDto,
  AgendaSessionDto,
} from "../schemas/agenda.schemas";
import type { AgendaSession, SessionFormat } from "../types/agenda.types";
import { reorderGroup } from "./agenda-plan";

// From the API's DTOs to what the screens use, and the one change to a cached list that the screens
// make before the server has answered (a reorder). Pure functions, tested without a component.

const FORMATS: Record<AgendaSessionDto["type"], SessionFormat> = {
  keynote: "Keynote",
  talk: "Talk",
  workshop: "Workshop",
  panel: "Panel",
};

/**
 * The session's own page. The events feature has the same address in `publicSessionHref`; it
 * imports this feature (through registrations), so the path is written here too.
 */
export function sessionHref(eventSlug: string, sessionId: string): string {
  return `/events/${eventSlug}/sessions/${sessionId}`;
}

export function toAgendaSession(dto: AgendaSessionDto): AgendaSession {
  return {
    id: dto.id,
    eventId: dto.eventId,
    eventTitle: dto.eventTitle,
    eventRegistered: dto.eventRegistered,
    eventEnded: dto.eventEnded,
    title: dto.title,
    startsAt: dto.startsAt,
    endsAt: dto.endsAt,
    hall: dto.hall,
    format: FORMATS[dto.type],
    speakers: dto.speakers,
    seat: dto.seat,
    capacity: dto.capacity ?? undefined,
    cancelled: dto.cancelled,
    href: sessionHref(dto.eventSlug, dto.id),
  };
}

/**
 * The agenda list after one clash group was ranked: the group's sessions keep the places they had
 * in the list and take the new order, with positions 1..n (what the server will write).
 */
export function reorderItems(
  items: readonly AgendaItemDto[],
  sessionIds: readonly string[],
): AgendaItemDto[] {
  const order = reorderGroup(
    items.map((item) => item.id),
    sessionIds,
  );
  const byId = new Map(items.map((item) => [item.id, item]));
  return order.flatMap((id) => {
    const item = byId.get(id);
    if (!item) return [];
    const rank = sessionIds.indexOf(id);
    return [rank === -1 ? item : { ...item, position: rank + 1 }];
  });
}
