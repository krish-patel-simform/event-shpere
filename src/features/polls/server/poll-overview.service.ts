import "server-only";
import { PERMISSION } from "../../../core/auth/permission-catalog";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
// Direct file import: the core/http barrel also pulls in the route wrapper and cookies.
import { ForbiddenError } from "../../../core/http/errors";
import {
  organizerService,
  type OrganizerService,
} from "../../organizer/server";
import type {
  ListPollOverviewQuery,
  OverviewEventDto,
  OverviewSessionDto,
  OverviewStatus,
  PollOverviewMeta,
} from "../schemas/polls-overview.schemas";
import { pollChangeSignal, type PollChangeSignal } from "./poll-change-signal";
import {
  pollOverviewRepository,
  type OverviewEventRow,
  type OverviewScope,
  type OverviewSessionRow,
  type PollOverviewRepository,
} from "./poll-overview.repository";
import { pollRepository, type PollRepository } from "./poll.repository";

export type PollOverviewActor = Pick<
  CurrentUser,
  "id" | "role" | "permissions"
>;

export type PollOverviewServiceDeps = {
  repository: Pick<PollOverviewRepository, "listOverview">;
  /** Closes the polls whose planned closing time has come, so none is counted as open. */
  pollRepository: Pick<PollRepository, "closeDue">;
  /** An organizer may manage polls only while an admin's approval stands. */
  organizerVerification: Pick<OrganizerService, "assertVerifiedOrganizer">;
  /** Tells the live stream something changed; its calls never throw. */
  changeSignal: Pick<PollChangeSignal, "bumpPoll">;
  now?: () => Date;
};

/** Where something that runs from `start` to `end` stands at `at`. */
function statusAt(start: Date, end: Date, at: Date): OverviewStatus {
  if (end.getTime() <= at.getTime()) return "ended";
  if (start.getTime() <= at.getTime()) return "live";
  return "upcoming";
}

/** The share of the room that voted, as a whole percent; null with no votes or no seats. */
function reachOf(voters: number, roomSize: number): number | null {
  if (voters === 0 || roomSize === 0) return null;
  return Math.min(100, Math.round((voters * 100) / roomSize));
}

/** Picks fields one by one, so no column added to a table later leaves by accident. */
function toSessionDto(row: OverviewSessionRow, at: Date): OverviewSessionDto {
  return {
    id: row.id,
    title: row.title,
    status: statusAt(row.startAt, row.endAt, at),
    startAt: row.startAt.toISOString(),
    endAt: row.endAt.toISOString(),
    hallName: row.hallName,
    speakers: row.speakers,
    polls: { open: row.open, closed: row.closed, draft: row.draft },
    votes: row.votes,
    reach: reachOf(row.voters, row.roomSize),
    roomSize: row.roomSize,
    openPoll: row.openPoll && {
      id: row.openPoll.id,
      question: row.openPoll.question,
      votes: row.openPoll.votes,
      openedAt: row.openPoll.openedAt.toISOString(),
    },
  };
}

function toEventDto(row: OverviewEventRow, at: Date): OverviewEventDto {
  return {
    id: row.id,
    title: row.title,
    status: statusAt(row.startAt, row.endAt, at),
    startAt: row.startAt.toISOString(),
    endAt: row.endAt.toISOString(),
    timezone: row.timezone,
    venue:
      row.venueName && row.venueCity
        ? { name: row.venueName, city: row.venueCity }
        : null,
    organizer: { id: row.organizerId, name: row.organizerName },
    sessions: row.sessions.map((session) => toSessionDto(session, at)),
  };
}

/**
 * The polls overview (the "Polls" page of the organizer, the admin and the speaker). One service
 * for the three, because only WHICH sessions differs: it follows the permission ladder the poll
 * service uses to let someone manage a session's polls, so a person sees here exactly the
 * sessions whose polls they may manage there. It only reads.
 */
export function createPollOverviewService(deps: PollOverviewServiceDeps) {
  const now = deps.now ?? (() => new Date());

  const has = (actor: PollOverviewActor, code: string) =>
    actor.permissions.has(code);

  /** The widest permission wins: admin any session, organizer their events', speaker their own. */
  async function resolveScope(
    actor: PollOverviewActor,
  ): Promise<OverviewScope> {
    if (has(actor, PERMISSION.POLL_MANAGE_ALL)) return { kind: "all" };
    if (has(actor, PERMISSION.POLL_MANAGE_EVENT)) {
      // 403 for an organizer whose approval was taken back; null when there is no organizer profile.
      const organizerId =
        await deps.organizerVerification.assertVerifiedOrganizer(actor);
      if (organizerId === null) throw new ForbiddenError();
      return { kind: "organizer", organizerId };
    }
    if (has(actor, PERMISSION.POLL_MANAGE_ASSIGNED)) {
      return { kind: "speaker", userId: actor.id };
    }
    throw new ForbiddenError();
  }

  return {
    /**
     * One page of events with their sessions and the poll figures of each, in the caller's reach.
     * Who the caller is decides the reach: nothing in the query can widen it (the organizer filter
     * is read for an admin only). Someone with none of the three permissions gets 403.
     */
    async listOverview(
      query: ListPollOverviewQuery,
      actor: PollOverviewActor,
    ): Promise<{ items: OverviewEventDto[]; meta: PollOverviewMeta }> {
      const scope = await resolveScope(actor);
      const at = now();

      // The figures count polls by status in SQL, so a poll that is due must be closed first or it
      // would still be counted as open. Every session at once: it is one statement.
      const closed = await deps.pollRepository.closeDue(at);
      await Promise.all(
        closed.map((row) => deps.changeSignal.bumpPoll(row.id)),
      );

      const { page, pageSize } = query;
      const { events, total, counts, totals, eventOptions } =
        await deps.repository.listOverview({
          scope,
          at,
          status: query.status,
          eventId: query.eventId,
          organizerId: scope.kind === "all" ? query.organizerId : undefined,
          withPolls: query.withPolls,
          // page/pageSize (what the caller asks) → limit/offset (what SQL needs).
          limit: pageSize,
          offset: (page - 1) * pageSize,
        });

      return {
        items: events.map((event) => toEventDto(event, at)),
        meta: { page, pageSize, total, counts, totals, events: eventOptions },
      };
    },
  };
}

export type PollOverviewService = ReturnType<typeof createPollOverviewService>;

export const pollOverviewService = createPollOverviewService({
  repository: pollOverviewRepository,
  pollRepository,
  organizerVerification: organizerService,
  changeSignal: pollChangeSignal,
});
