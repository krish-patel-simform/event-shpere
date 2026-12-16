import "server-only";
import { PERMISSION } from "../../../core/auth/permission-catalog";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
import { dayStart } from "../../../core/format/india-day";
// Direct file import: the core/http barrel also pulls in the route wrapper and cookies.
import { ForbiddenError } from "../../../core/http/errors";
import type {
  ScheduleDayDto,
  ScheduleItemDto,
  SpeakerScheduleDaysQuery,
  SpeakerScheduleQuery,
} from "../schemas/speaker-schedule.schemas";
import {
  speakerScheduleRepository,
  type ScheduleRow,
  type SpeakerScheduleRepository,
} from "./speaker-schedule.repository";

export type SpeakerScheduleActor = Pick<CurrentUser, "id" | "permissions">;

export type SpeakerScheduleServiceDeps = {
  repository: Pick<SpeakerScheduleRepository, "listDays" | "listDay">;
  /** The clock, so a test can say what "now" is. */
  now?: () => Date;
};

const DAY_MS = 86_400_000;

/**
 * Picks fields one by one, so no column added to a table later leaves by accident. Null when the
 * row has no time or is a draft: the query never returns one, but a DTO with a missing time would
 * break the page, so the mapping refuses it instead of guessing.
 */
export function toScheduleItemDto(row: ScheduleRow): ScheduleItemDto | null {
  if (!row.startAt || !row.endAt) return null;
  if (row.status === "draft") return null;
  return {
    id: row.id,
    title: row.title,
    type: row.type,
    mode: row.mode,
    status: row.status,
    startAt: row.startAt.toISOString(),
    endAt: row.endAt.toISOString(),
    hallName: row.hallName,
    isMine: row.isMine,
    speakers: row.speakers.map((speaker) => ({
      name: `${speaker.firstName} ${speaker.lastName}`.trim(),
      isYou: speaker.isYou,
    })),
    registrations: { registered: row.booked, capacity: row.hallCapacity },
    event: {
      id: row.eventId,
      slug: row.eventSlug,
      title: row.eventTitle,
      timezone: row.eventTimezone,
      status: row.eventStatus,
    },
  };
}

/**
 * The speaker's "My schedule" (a calendar of the sessions they present, optionally with the whole
 * programme of their events). Whose schedule it is comes from the login (there is no id in the
 * URL), so a speaker can never read another's. Times are an IST day, like the agenda.
 */
export function createSpeakerScheduleService(deps: SpeakerScheduleServiceDeps) {
  const now = deps.now ?? (() => new Date());

  function assertSpeaker(actor: SpeakerScheduleActor) {
    if (!actor.permissions.has(PERMISSION.SPEAKER_MANAGE_OWN)) {
      throw new ForbiddenError();
    }
  }

  return {
    /** The days that have a session in the scope, oldest first, for the calendar's dots. */
    async listDays(
      query: SpeakerScheduleDaysQuery,
      actor: SpeakerScheduleActor,
    ): Promise<ScheduleDayDto[]> {
      assertSpeaker(actor);
      return deps.repository.listDays({
        userId: actor.id,
        scope: query.scope,
      });
    },

    /** One IST day's sessions, earliest first. A day with none is an empty list, not an error. */
    async getDay(
      query: SpeakerScheduleQuery,
      actor: SpeakerScheduleActor,
    ): Promise<ScheduleItemDto[]> {
      assertSpeaker(actor);
      // [midnight IST, next midnight IST): IST has no daylight saving, so a day is 24 hours.
      const from = new Date(dayStart(query.date));
      const rows = await deps.repository.listDay({
        userId: actor.id,
        scope: query.scope,
        from,
        to: new Date(from.getTime() + DAY_MS),
        now: now(),
      });
      return rows.flatMap((row) => toScheduleItemDto(row) ?? []);
    },
  };
}

export type SpeakerScheduleService = ReturnType<
  typeof createSpeakerScheduleService
>;

export const speakerScheduleService = createSpeakerScheduleService({
  repository: speakerScheduleRepository,
});
