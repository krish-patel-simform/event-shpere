import "server-only";
import { PERMISSION } from "../../../core/auth/permission-catalog";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
// Direct file imports: the core/http barrel also pulls in the route wrapper and cookies.
import { ForbiddenError } from "../../../core/http/errors";
import { reportFailure } from "../../../core/http/report-failure";
import { speakerService, type SpeakerService } from "../../speakers/server";
import {
  SPEAKER_DASHBOARD_CHART_DAYS,
  SPEAKER_DASHBOARD_TODO_LIMIT,
  type SpeakerKpisDto,
  type SpeakerRegistrationsChartDto,
  type SpeakerTodoDto,
} from "../schemas/speaker-dashboard.schemas";
import { dayStart } from "../../../core/format/india-day";
import { lastDays } from "../utils/last-days";
import {
  speakerDashboardRepository,
  type SpeakerDashboardRepository,
} from "./speaker-dashboard.repository";

export type SpeakerDashboardActor = Pick<CurrentUser, "id" | "permissions">;

export type SpeakerDashboardServiceDeps = {
  repository: Pick<
    SpeakerDashboardRepository,
    | "countSessions"
    | "countRegistrations"
    | "countRegistrationsByDay"
    | "countRegistrationsBefore"
    | "listUpcomingSessionsWithoutPoll"
  >;
  /** The speaker's own profile (bio and photo live in the CMS, so it is read there). */
  speakerProfile: Pick<SpeakerService, "getOwnProfile">;
  /** The clock, so a test can say what "now" is. */
  now?: () => Date;
};

const DAY_MS = 24 * 60 * 60 * 1000;

export function createSpeakerDashboardService(
  deps: SpeakerDashboardServiceDeps,
) {
  const now = deps.now ?? (() => new Date());

  /**
   * Who is asking, checked before anything is read. The caller needs SPEAKER_MANAGE_OWN (the
   * speaker's permission, the one "My sessions" uses); whose sessions these are is the login's
   * user id, so there is nothing to look up and nothing to trust from the request. An admin or
   * attendee is refused, and a speaker with no sessions simply gets zeros.
   */
  function assertSpeaker(actor: SpeakerDashboardActor) {
    if (!actor.permissions.has(PERMISSION.SPEAKER_MANAGE_OWN)) {
      throw new ForbiddenError();
    }
  }

  /** True when the profile still lacks a bio or a photo. A CMS outage hides the to-do, no more. */
  async function profileIsIncomplete(userId: string): Promise<boolean> {
    try {
      const profile = await deps.speakerProfile.getOwnProfile(userId);
      return profile.bio.trim() === "" || profile.photo === null;
    } catch (error) {
      // The profile lives in the CMS. If it is down, a to-do list that fails as a whole would
      // be worse than one without this item, so report it and carry on.
      reportFailure("[speaker-dashboard] reading the profile failed:", error);
      return false;
    }
  }

  return {
    /**
     * All the KPI cards in one answer. The two count queries do not depend on each other, so
     * they are sent together with Promise.all. If one fails, the whole answer fails (a row of
     * cards with a missing one would mislead more than an error).
     */
    async getKpis(actor: SpeakerDashboardActor): Promise<SpeakerKpisDto> {
      assertSpeaker(actor);
      const at = now();
      const weekStart = new Date(at.getTime() - 7 * DAY_MS);

      const [sessions, registrations] = await Promise.all([
        deps.repository.countSessions(actor.id, at),
        deps.repository.countRegistrations(actor.id, weekStart),
      ]);

      return {
        upcomingSessions: sessions.upcoming,
        draftSessions: sessions.draft,
        registrations: registrations.total,
        registrationsThisWeek: registrations.thisWeek,
      };
    },

    /**
     * The running total of bookings for the last 14 days (oldest first). Two reads sent together:
     * the bookings per day in the window, and how many there were before it. The service walks
     * the days adding each day's bookings to the total, so a day with none repeats the day before.
     */
    async getRegistrationsChart(
      actor: SpeakerDashboardActor,
    ): Promise<SpeakerRegistrationsChartDto> {
      assertSpeaker(actor);
      const dates = lastDays(now(), SPEAKER_DASHBOARD_CHART_DAYS);
      const firstDay = new Date(dayStart(dates[0])); // midnight IST

      const [perDay, before] = await Promise.all([
        deps.repository.countRegistrationsByDay(actor.id, firstDay),
        deps.repository.countRegistrationsBefore(actor.id, firstDay),
      ]);

      const byDay = new Map(perDay.map((row) => [row.date, row.total]));
      let total = before;
      const days = dates.map((date) => {
        total += byDay.get(date) ?? 0;
        return { date, total };
      });

      return { days };
    },

    /**
     * What the speaker still has to do, worked out from real data (nothing is stored): the
     * profile first if it lacks a bio or a photo, then one "prepare a poll" per upcoming session
     * that has none, soonest first. A finished item is simply not listed.
     */
    async getTodos(actor: SpeakerDashboardActor): Promise<SpeakerTodoDto[]> {
      assertSpeaker(actor);

      const [incomplete, sessions] = await Promise.all([
        profileIsIncomplete(actor.id),
        deps.repository.listUpcomingSessionsWithoutPoll(
          actor.id,
          now(),
          SPEAKER_DASHBOARD_TODO_LIMIT,
        ),
      ]);

      const todos: SpeakerTodoDto[] = [];
      if (incomplete) todos.push({ kind: "complete_profile" });
      for (const session of sessions) {
        todos.push({
          kind: "prepare_poll",
          sessionId: session.id,
          sessionTitle: session.title,
          startAt: session.startAt.toISOString(),
          timezone: session.timezone,
        });
      }
      return todos;
    },
  };
}

export type SpeakerDashboardService = ReturnType<
  typeof createSpeakerDashboardService
>;

export const speakerDashboardService = createSpeakerDashboardService({
  repository: speakerDashboardRepository,
  speakerProfile: speakerService,
});
