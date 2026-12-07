import {
  formatEventDates,
  thumbDate,
  zoneLabel,
  zonedParts,
} from "../../../core/format/format-zoned";
import type {
  MyPollEventGroupDto,
  MyPollSessionDto,
} from "../schemas/my-polls.schemas";
import type { PollDto } from "../schemas/poll.schemas";
import { pollVoteState } from "./live-polls";

// How the attendee's "Live polls" list says what an event and a session are. Plain functions: the
// clock is passed in (`now`, in ms), so the result never depends on when the test runs.

export type EventTimeStatus = "live" | "upcoming" | "ended";

/** Where an event stands in time: running now, still to come, or over. */
export function eventTimeStatus(
  event: Pick<MyPollEventGroupDto["event"], "startAt" | "endAt">,
  now: number,
): EventTimeStatus {
  if (Date.parse(event.endAt) <= now) return "ended";
  return Date.parse(event.startAt) > now ? "upcoming" : "live";
}

/** The date block, the dates and the venue of an event, in the event's own zone. */
export function eventHeading(event: MyPollEventGroupDto["event"], now: number) {
  const { day, month } = thumbDate(event.startAt, event.timezone);
  return {
    day,
    month,
    dates: formatEventDates(event.startAt, event.endAt, event.timezone, {
      weekday: true,
    }),
    venue: event.venue ? `${event.venue.name}, ${event.venue.city}` : "Online",
    status: eventTimeStatus(event, now),
  };
}

/** "Thu 3 Dec · 10:00 – 10:45 IST", in the event's zone; null for a session with no slot yet. */
export function sessionWhen(
  session: Pick<MyPollSessionDto, "startAt" | "endAt">,
  timezone: string,
): string | null {
  if (!session.startAt || !session.endAt) return null;
  const start = zonedParts(session.startAt, timezone);
  const end = zonedParts(session.endAt, timezone);
  return `${start.weekday} ${start.day} ${start.month} · ${start.hour}:${start.minute} – ${end.hour}:${end.minute} ${zoneLabel(timezone)}`;
}

/** The session's place: its hall, or "Online" when it has none. */
export function sessionPlace(session: Pick<MyPollSessionDto, "hallName">) {
  return session.hallName ?? "Online";
}

/** The first poll still open for this person to vote in, with where it is, for the green banner. */
export function firstPollToVote(groups: readonly MyPollEventGroupDto[]): {
  session: MyPollSessionDto;
  poll: PollDto;
} | null {
  for (const group of groups) {
    for (const session of group.sessions) {
      const poll = session.polls.find((p) => pollVoteState(p) === "to-vote");
      if (poll) return { session, poll };
    }
  }
  return null;
}
