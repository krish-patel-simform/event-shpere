import "server-only";
import type {
  MyPollEventGroupDto,
  PollDetailDto,
  PollEventInfo,
  PollSessionInfo,
} from "../schemas/my-polls.schemas";
import type { PollDto, PollResultsDto } from "../schemas/poll.schemas";
import type {
  MyPollEventRow,
  MyPollSessionRow,
  PollWithOptions,
  SessionDetails,
  VoteTally,
} from "./poll.repository";

/** The event around a poll: fields picked one by one, so a new column cannot leave by accident. */
function toEventInfo(event: MyPollEventRow["event"]): PollEventInfo {
  return {
    id: event.id,
    slug: event.slug,
    title: event.title,
    startAt: event.startAt.toISOString(),
    endAt: event.endAt.toISOString(),
    timezone: event.timezone,
    venue:
      event.venueName !== null && event.venueCity !== null
        ? { name: event.venueName, city: event.venueCity }
        : null,
  };
}

function toSessionInfo(
  session: Omit<MyPollSessionRow, "polls">,
): PollSessionInfo {
  return {
    id: session.id,
    title: session.title,
    startAt: session.startAt?.toISOString() ?? null,
    endAt: session.endAt?.toISOString() ?? null,
    hallName: session.hallName,
    speakers: session.speakers,
    roomSize: session.roomSize,
  };
}

/**
 * One event of the attendee's "my polls" list. `pollDtos` has every poll of the page by its id
 * (already shaped for this person), so the rows only decide the grouping and the order.
 */
export function toMyPollEventGroupDto(
  group: MyPollEventRow,
  pollDtos: ReadonlyMap<string, PollDto>,
): MyPollEventGroupDto {
  return {
    event: toEventInfo(group.event),
    sessions: group.sessions.map((session) => ({
      ...toSessionInfo(session),
      polls: session.polls.flatMap((poll) => {
        const dto = pollDtos.get(poll.id);
        return dto ? [dto] : [];
      }),
    })),
  };
}

/** One poll for its own page: the poll for this person, with its event and session around it. */
export function toPollDetailDto(
  poll: PollDto,
  details: SessionDetails,
): PollDetailDto {
  return {
    ...poll,
    event: toEventInfo(details.event),
    session: toSessionInfo(details.session),
  };
}

/** Counts per option, in the order the options were written. Percent is of the voters. */
export function toPollResultsDto(
  poll: PollWithOptions,
  tally: VoteTally,
): PollResultsDto {
  const options = [...poll.options]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((option) => {
      const votes = tally.perOption.get(option.id) ?? 0;
      return {
        optionId: option.id,
        label: option.label,
        votes,
        percent:
          tally.voters === 0
            ? 0
            : Math.round((votes / tally.voters) * 1000) / 10,
      };
    });
  return { voters: tally.voters, options };
}

/** One poll for the caller: never the creator's id or any other person's vote. */
export function toPollDto(
  poll: PollWithOptions,
  extras: { myVote: string[]; results: PollResultsDto | null },
): PollDto {
  return {
    id: poll.id,
    sessionId: poll.sessionId,
    question: poll.question,
    type: poll.type,
    status: poll.status,
    showResults: poll.showResults,
    openedAt: poll.openedAt?.toISOString() ?? null,
    closedAt: poll.closedAt?.toISOString() ?? null,
    createdAt: poll.createdAt.toISOString(),
    options: [...poll.options]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((option) => ({
        id: option.id,
        label: option.label,
        sortOrder: option.sortOrder,
      })),
    myVote: extras.myVote,
    results: extras.results,
  };
}
