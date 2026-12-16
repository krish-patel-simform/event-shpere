import "server-only";
import { PERMISSION } from "../../../core/auth/permission-catalog";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
// Direct file import: the core/http barrel also pulls in the route wrapper and cookies.
import { ForbiddenError } from "../../../core/http/errors";
import type { AttendeeKpisDto } from "../schemas/attendee-dashboard.schemas";
import {
  attendeeDashboardRepository,
  type AttendeeDashboardRepository,
} from "./attendee-dashboard.repository";

export type AttendeeDashboardActor = Pick<CurrentUser, "id" | "permissions">;

export type AttendeeDashboardServiceDeps = {
  repository: Pick<
    AttendeeDashboardRepository,
    "countUpcomingEvents" | "countUpcomingBookedSessions" | "countPollsVoted"
  >;
  /** The clock, so a test can say what "now" is. */
  now?: () => Date;
};

export function createAttendeeDashboardService(
  deps: AttendeeDashboardServiceDeps,
) {
  const now = deps.now ?? (() => new Date());

  return {
    /**
     * All the KPI cards in one answer. The three count queries do not depend on each other, so
     * they are sent together with Promise.all: the answer takes as long as the slowest, and the
     * browser makes one request. If one fails, the whole answer fails (a row of cards with a
     * missing one would mislead more than an error).
     *
     * Whose numbers these are is the login's user id: there is nothing to look up and nothing to
     * trust from the request. The caller needs REGISTRATION_VIEW_OWN (every account that can hold
     * a ticket has it); anyone without it is refused before anything is read.
     */
    async getKpis(actor: AttendeeDashboardActor): Promise<AttendeeKpisDto> {
      if (!actor.permissions.has(PERMISSION.REGISTRATION_VIEW_OWN)) {
        throw new ForbiddenError();
      }
      const at = now();

      const [upcomingEvents, sessionsBooked, pollsVoted] = await Promise.all([
        deps.repository.countUpcomingEvents(actor.id, at),
        deps.repository.countUpcomingBookedSessions(actor.id, at),
        deps.repository.countPollsVoted(actor.id),
      ]);

      return { upcomingEvents, sessionsBooked, pollsVoted };
    },
  };
}

export type AttendeeDashboardService = ReturnType<
  typeof createAttendeeDashboardService
>;

export const attendeeDashboardService = createAttendeeDashboardService({
  repository: attendeeDashboardRepository,
});
