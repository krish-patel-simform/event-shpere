import {
  formatEventDates,
  thumbDate,
  zonedParts,
} from "@/src/core/format/format-zoned";
import type {
  OverviewEventDto,
  OverviewSessionDto,
} from "../schemas/polls-overview.schemas";
import type {
  OverviewEvent,
  OverviewSession,
} from "../types/polls-overview.types";

// What the overview API answers (ISO times, the event's zone) → what the screens draw (the labels
// of the design: "Wed 3 · 10:00–10:45", "03 DEC"). Pure, so it is tested without a screen. Every
// time is shown in the EVENT's zone, so everyone reads the clock the organizer set.

function toSession(dto: OverviewSessionDto, timezone: string): OverviewSession {
  const start = zonedParts(dto.startAt, timezone);
  const end = zonedParts(dto.endAt, timezone);
  const opened = dto.openPoll
    ? zonedParts(dto.openPoll.openedAt, timezone)
    : null;
  return {
    id: dto.id,
    title: dto.title,
    speakers:
      dto.speakers.length > 0 ? dto.speakers.join(", ") : "No speaker yet",
    place: dto.hallName ?? "Online",
    status: dto.status,
    whenLabel: `${start.weekday} ${start.day} · ${start.hour}:${start.minute}–${end.hour}:${end.minute}`,
    polls: dto.polls,
    // "No votes yet" is null on the screen, not a zero.
    votes: dto.votes === 0 ? null : dto.votes,
    reach: dto.reach,
    roomSize: dto.roomSize === 0 ? null : dto.roomSize,
    openPoll: dto.openPoll &&
      opened && {
        id: dto.openPoll.id,
        question: dto.openPoll.question,
        votes: dto.openPoll.votes,
        openedLabel: `Opened ${opened.hour}:${opened.minute}`,
      },
  };
}

/** The events of the API's page as the overview screens draw them. */
export function toOverviewEvents(
  events: readonly OverviewEventDto[],
): OverviewEvent[] {
  return events.map((event) => {
    const { day, month } = thumbDate(event.startAt, event.timezone);
    return {
      id: event.id,
      title: event.title,
      day,
      month,
      dates: formatEventDates(event.startAt, event.endAt, event.timezone, {
        weekday: true,
      }),
      venue: event.venue
        ? `${event.venue.name}, ${event.venue.city}`
        : "Online",
      status: event.status,
      organizer: event.organizer,
      sessions: event.sessions.map((session) =>
        toSession(session, event.timezone),
      ),
    };
  });
}
