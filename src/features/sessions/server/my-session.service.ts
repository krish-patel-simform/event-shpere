import "server-only";
import { PERMISSION } from "../../../core/auth/permission-catalog";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
import { zonedDayKey } from "../../../core/format/format-zoned";
// Direct file import: the core/http barrel also pulls in the route wrapper and cookies.
import { ForbiddenError, NotFoundError } from "../../../core/http/errors";
import type {
  ListMySessionsQuery,
  MySessionDetailDto,
  MySessionDto,
  MySessionsMeta,
  RegistrationDay,
} from "../schemas/my-sessions.schemas";
import {
  mySessionRepository,
  type MySessionRepository,
  type MySessionRow,
} from "./my-session.repository";

export type MySessionActor = Pick<CurrentUser, "id" | "permissions">;

export type MySessionServiceDeps = {
  repository: Pick<
    MySessionRepository,
    | "listForSpeaker"
    | "findForSpeaker"
    | "listSpeakers"
    | "countRegistrationsByDay"
    | "countCheckIns"
  >;
  now?: () => Date;
};

/** How many days the "new registrations" chart covers, today included. */
export const REGISTRATION_TREND_DAYS = 7;
const DAY_MS = 86_400_000;

/** Picks fields one by one, so no column added to a table later leaves by accident. */
export function toMySessionDto(row: MySessionRow): MySessionDto {
  return {
    id: row.id,
    title: row.title,
    type: row.type,
    mode: row.mode,
    status: row.status,
    startAt: row.startAt?.toISOString() ?? null,
    endAt: row.endAt?.toISOString() ?? null,
    updatedAt: row.updatedAt.toISOString(),
    price: row.price,
    hallName: row.hallName,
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
 * The last `days` calendar days of the event's own zone, oldest first, each with its count (zero
 * for a day with no bookings). Days are stepped back by 24 h from `now` and named in the zone; a
 * day that a daylight-saving change would repeat is listed once.
 */
function fillTrend(
  counts: readonly { day: string; count: number }[],
  timezone: string,
  now: Date,
  days: number,
): RegistrationDay[] {
  const byDay = new Map(counts.map((row) => [row.day, row.count]));
  const keys: string[] = [];
  for (let back = days - 1; back >= 0; back -= 1) {
    const key = zonedDayKey(new Date(now.getTime() - back * DAY_MS), timezone);
    if (!keys.includes(key)) keys.push(key);
  }
  return keys.map((date) => ({ date, count: byDay.get(date) ?? 0 }));
}

export function createMySessionService(deps: MySessionServiceDeps) {
  const now = deps.now ?? (() => new Date());

  function assertSpeaker(actor: MySessionActor) {
    if (!actor.permissions.has(PERMISSION.SPEAKER_MANAGE_OWN)) {
      throw new ForbiddenError();
    }
  }

  return {
    /**
     * The sessions the signed-in speaker presents, one page, filtered and sorted as the "My
     * sessions" page asks. Whose sessions these are comes from the login (there is no id in the
     * URL), so a speaker can never list another speaker's. A user who is not a speaker has
     * nothing to list: 403.
     */
    async listMySessions(
      query: ListMySessionsQuery,
      actor: MySessionActor,
    ): Promise<{ items: MySessionDto[]; meta: MySessionsMeta }> {
      assertSpeaker(actor);
      const { status, search, eventId, type, sort, page, pageSize } = query;

      const { rows, total, counts, events } =
        await deps.repository.listForSpeaker({
          userId: actor.id,
          status,
          // An empty search (after trim) counts as no search.
          search: search || undefined,
          eventId,
          type,
          sort,
          // page/pageSize (what the caller asks) → limit/offset (what SQL needs).
          limit: pageSize,
          offset: (page - 1) * pageSize,
        });

      return {
        items: rows.map(toMySessionDto),
        meta: { page, pageSize, total, counts, events },
      };
    },

    /**
     * One of the speaker's own sessions, for its page: the facts, everyone presenting, the seats,
     * the last days of bookings and, once it is over, how many people checked in. A session that
     * is not theirs (or does not exist) is a 404, never a 403, so its existence is not revealed.
     */
    async getMySession(
      sessionId: string,
      actor: MySessionActor,
    ): Promise<MySessionDetailDto> {
      assertSpeaker(actor);
      const row = await deps.repository.findForSpeaker({
        userId: actor.id,
        sessionId,
      });
      if (!row) throw new NotFoundError("Session not found");

      const at = now();
      const scheduled = row.status === "scheduled";
      const finished = scheduled && row.endAt !== null && row.endAt <= at;

      const [speakers, trendCounts, attended] = await Promise.all([
        deps.repository.listSpeakers({ sessionId, userId: actor.id }),
        // Bookings only exist for a scheduled session: a draft or cancelled one has no chart.
        scheduled
          ? deps.repository.countRegistrationsByDay({
              sessionId,
              timezone: row.eventTimezone,
              // Wider than the chart by a day, so the first day is whole in any zone.
              since: new Date(
                at.getTime() - (REGISTRATION_TREND_DAYS + 1) * DAY_MS,
              ),
            })
          : Promise.resolve([]),
        finished
          ? deps.repository.countCheckIns(sessionId)
          : Promise.resolve(null),
      ]);

      return {
        ...toMySessionDto(row),
        onlineUrl: row.onlineUrl,
        speakers: speakers.map((speaker) => ({
          name: `${speaker.firstName} ${speaker.lastName}`.trim(),
          role: speaker.role,
          isYou: speaker.isYou,
        })),
        attended,
        registrationTrend: scheduled
          ? fillTrend(
              trendCounts,
              row.eventTimezone,
              at,
              REGISTRATION_TREND_DAYS,
            )
          : [],
      };
    },
  };
}

export type MySessionService = ReturnType<typeof createMySessionService>;

export const mySessionService = createMySessionService({
  repository: mySessionRepository,
});
