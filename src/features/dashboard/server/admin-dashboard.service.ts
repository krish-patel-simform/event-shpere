import "server-only";
import { PERMISSION } from "../../../core/auth/permission-catalog";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
// Direct file import: the core/http barrel also pulls in the route wrapper and cookies.
import { ForbiddenError } from "../../../core/http/errors";
import {
  ADMIN_DASHBOARD_LIST_LIMIT,
  ADMIN_DASHBOARD_SIGNUP_WEEKS,
  type AdminChartsDto,
  type AdminKpisDto,
  type AdminKpisQuery,
  type AdminPendingOrganizersMeta,
  type PendingOrganizerDto,
  type UpcomingEventDto,
} from "../schemas/admin-dashboard.schemas";
import {
  adminDashboardRepository,
  type AdminDashboardRepository,
  type PendingOrganizerRow,
  type UpcomingEventRow,
} from "./admin-dashboard.repository";
import { lastWeekStarts } from "../utils/week-starts";

export type AdminDashboardActor = Pick<CurrentUser, "id" | "permissions">;

export type AdminDashboardServiceDeps = {
  repository: Pick<
    AdminDashboardRepository,
    | "countUsers"
    | "countOrganizers"
    | "countEvents"
    | "countRegistrations"
    | "countAttendeeSignupsByWeek"
    | "countOrganizerApplicationsByWeek"
    | "countEventsByStatus"
    | "countAccountsByRole"
    | "listPendingOrganizers"
    | "listUpcomingEvents"
  >;
  /** The clock, so a test can say what "now" is. */
  now?: () => Date;
};

// Fields are picked one by one: nothing the row happens to carry can leave by accident.
function toPendingOrganizerDto(row: PendingOrganizerRow): PendingOrganizerDto {
  return {
    id: row.id,
    organizerFirstName: row.organizerFirstName,
    organizerLastName: row.organizerLastName,
    email: row.email,
    // The admin only needs yes/no, not when.
    emailVerified: row.emailVerifiedAt !== null,
    organizationName: row.organizationName,
    organizationWebsite: row.organizationWebsite,
    appliedAt: row.appliedAt.toISOString(),
  };
}

function toUpcomingEventDto(row: UpcomingEventRow): UpcomingEventDto {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    status: row.status,
    startAt: row.startAt.toISOString(),
    endAt: row.endAt.toISOString(),
    timezone: row.timezone,
    venue:
      row.venueName !== null
        ? { name: row.venueName, city: row.venueCity ?? "" }
        : null,
    organizer: { id: row.organizerId, name: row.organizerName },
    capacity: row.capacity,
    registered: row.registered,
  };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** +11 for 111 against 100, rounded. null when the period before had none: no base to compare. */
function changePercent(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

export function createAdminDashboardService(deps: AdminDashboardServiceDeps) {
  const now = deps.now ?? (() => new Date());

  return {
    /**
     * All the KPI cards in one answer. The four count queries do not depend on each other, so
     * they are sent together with Promise.all: the answer takes as long as the slowest one, not
     * the sum, and the browser makes one request instead of one per card. If one query fails the
     * whole answer fails (a card row with a missing card would mislead more than an error).
     * Only an admin may see platform-wide numbers (ANALYTICS_VIEW_ALL): anyone else gets 403.
     */
    async getKpis(
      query: AdminKpisQuery,
      actor: AdminDashboardActor,
    ): Promise<AdminKpisDto> {
      if (!actor.permissions.has(PERMISSION.ANALYTICS_VIEW_ALL)) {
        throw new ForbiddenError();
      }
      const { periodDays } = query;
      const at = now();
      // Two periods of the same length, back to back: this one, and the one before it.
      const periodStart = new Date(at.getTime() - periodDays * DAY_MS);
      const previousStart = new Date(
        periodStart.getTime() - periodDays * DAY_MS,
      );

      const [users, organizers, events, registrations] = await Promise.all([
        deps.repository.countUsers(periodStart),
        deps.repository.countOrganizers(),
        deps.repository.countEvents(at),
        deps.repository.countRegistrations(periodStart, previousStart),
      ]);

      return {
        periodDays,
        totalUsers: users.total,
        newUsers: users.newSince,
        approvedOrganizers: organizers.approved,
        pendingOrganizers: organizers.pending,
        publishedEvents: events.published,
        draftEvents: events.draft,
        registrations: registrations.current,
        registrationsChangePct: changePercent(
          registrations.current,
          registrations.previous,
        ),
        suspendedUsers: users.suspended,
      };
    },

    /**
     * The sign-ups chart and the two breakdowns in one answer. Four count queries that do not
     * depend on each other, sent together with Promise.all (one request for the browser, and the
     * answer takes as long as the slowest query, not the sum). The queries only return the weeks
     * and roles that have rows, so the answer is completed here: all 8 weeks, oldest first, and
     * all four roles, with zeros where there is nothing (a chart with a hole in its x axis, or a
     * missing role, would mislead). Only an admin may see platform-wide numbers
     * (ANALYTICS_VIEW_ALL): anyone else gets 403.
     */
    async getCharts(actor: AdminDashboardActor): Promise<AdminChartsDto> {
      if (!actor.permissions.has(PERMISSION.ANALYTICS_VIEW_ALL)) {
        throw new ForbiddenError();
      }
      const at = now();
      const weeks = lastWeekStarts(at, ADMIN_DASHBOARD_SIGNUP_WEEKS);
      // Everything from the first Monday on: the oldest bar is a whole week.
      const since = new Date(`${weeks[0]}T00:00:00Z`);

      const [attendees, applications, eventsByStatus, roles] =
        await Promise.all([
          deps.repository.countAttendeeSignupsByWeek(since),
          deps.repository.countOrganizerApplicationsByWeek(since),
          deps.repository.countEventsByStatus(at),
          deps.repository.countAccountsByRole(),
        ]);

      const attendeesByWeek = new Map(
        attendees.map((row) => [row.weekStart, row.total]),
      );
      const applicationsByWeek = new Map(
        applications.map((row) => [row.weekStart, row.total]),
      );
      const accountsByRole = { user: 0, speaker: 0, organizer: 0, admin: 0 };
      for (const { role, total } of roles) accountsByRole[role] = total;

      return {
        weeklySignups: weeks.map((weekStart) => ({
          weekStart,
          attendees: attendeesByWeek.get(weekStart) ?? 0,
          organizerApplications: applicationsByWeek.get(weekStart) ?? 0,
        })),
        eventsByStatus,
        accountsByRole,
      };
    },

    /**
     * The organizers waiting for approval: the oldest few, and how many wait in all. The same
     * permission as the organizers page (ORGANIZER_MANAGE): whoever may open that list may see
     * its first rows here. Anyone else gets 403 (the route checks it too; this is the second lock).
     */
    async listPendingOrganizers(actor: AdminDashboardActor): Promise<{
      items: PendingOrganizerDto[];
      meta: AdminPendingOrganizersMeta;
    }> {
      if (!actor.permissions.has(PERMISSION.ORGANIZER_MANAGE)) {
        throw new ForbiddenError();
      }
      const { rows, total } = await deps.repository.listPendingOrganizers(
        ADMIN_DASHBOARD_LIST_LIMIT,
      );
      return {
        items: rows.map(toPendingOrganizerDto),
        meta: { page: 1, pageSize: ADMIN_DASHBOARD_LIST_LIMIT, total },
      };
    },

    /**
     * The next few events by start date, whoever organizes them. Only an admin may see every
     * organizer's events (EVENT_MANAGE_ALL, the same permission as Manage events).
     */
    async listUpcomingEvents(
      actor: AdminDashboardActor,
    ): Promise<UpcomingEventDto[]> {
      if (!actor.permissions.has(PERMISSION.EVENT_MANAGE_ALL)) {
        throw new ForbiddenError();
      }
      const rows = await deps.repository.listUpcomingEvents(
        now(),
        ADMIN_DASHBOARD_LIST_LIMIT,
      );
      return rows.map(toUpcomingEventDto);
    },
  };
}

export type AdminDashboardService = ReturnType<
  typeof createAdminDashboardService
>;

export const adminDashboardService = createAdminDashboardService({
  repository: adminDashboardRepository,
});
