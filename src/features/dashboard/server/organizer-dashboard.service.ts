import "server-only";
import { PERMISSION } from "../../../core/auth/permission-catalog";
import type { CurrentUser } from "../../../core/auth/server/auth-session";
// Direct file import: the core/http barrel also pulls in the route wrapper and cookies.
import { ForbiddenError } from "../../../core/http/errors";
import {
  organizerService,
  type OrganizerService,
} from "../../organizer/server";
import {
  ANALYTICS_ATTENDANCE_EVENT_LIMIT,
  ANALYTICS_POLL_SLICE_LIMIT,
  type AnalyticsRangeQuery,
  type AttendanceDto,
  type PollParticipationDto,
  type TicketSalesDto,
} from "../schemas/organizer-analytics.schemas";
import {
  ORGANIZER_DASHBOARD_CHART_DAYS,
  ORGANIZER_DASHBOARD_EVENT_LIMIT,
  type OrganizerEventStatus,
  type OrganizerKpisDto,
  type OrganizerRegistrationsChartDto,
  type OrganizerTopEventDto,
} from "../schemas/organizer-dashboard.schemas";
import { addDays, dayStart } from "../../../core/format/india-day";
import { daysInRange, resolveAnalyticsRange } from "../utils/analytics-range";
import { lastDays } from "../utils/last-days";
import {
  organizerDashboardRepository,
  type OrganizerDashboardRepository,
  type OrganizerTopEventRow,
} from "./organizer-dashboard.repository";

export type OrganizerDashboardActor = Pick<
  CurrentUser,
  "id" | "role" | "permissions"
>;

export type OrganizerDashboardServiceDeps = {
  repository: Pick<
    OrganizerDashboardRepository,
    | "countEventsByStatus"
    | "countRegistrations"
    | "sumSeats"
    | "countRegistrationsByDay"
    | "listTopEventsByRegistrations"
    | "sumTicketSalesByDay"
    | "countAttendanceByEvent"
    | "countVotersByPoll"
  >;
  /** An organizer sees figures only while an admin's approval stands. */
  organizerVerification: Pick<OrganizerService, "assertVerifiedOrganizer">;
  /** The clock, so a test can say what "now" is. */
  now?: () => Date;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** +18 for 118 against 100, rounded. null when the period before had none: no base to compare. */
function changePercent(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/** What the organizer sees: "completed" is a published event whose end has passed. */
function toDisplayStatus(row: OrganizerTopEventRow, at: Date) {
  const status: OrganizerEventStatus =
    row.status === "published" && row.endAt.getTime() < at.getTime()
      ? "completed"
      : row.status;
  return status;
}

// Fields are picked one by one: nothing the row happens to carry can leave by accident.
function toTopEventDto(
  row: OrganizerTopEventRow,
  at: Date,
): OrganizerTopEventDto {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    status: toDisplayStatus(row, at),
    startAt: row.startAt.toISOString(),
    endAt: row.endAt.toISOString(),
    timezone: row.timezone,
    city: row.city,
    ticketPrice: row.ticketPrice,
    currency: row.currency,
    capacity: row.capacity,
    registered: row.registered,
    sessionCount: row.sessionCount,
  };
}

export function createOrganizerDashboardService(
  deps: OrganizerDashboardServiceDeps,
) {
  const now = deps.now ?? (() => new Date());

  /**
   * Whose figures these are, from the login and nothing else. The caller needs
   * ANALYTICS_VIEW_EVENT (the organizer's analytics permission), and an organizer must still be
   * approved (403 while waiting or after a rejection). The answer is the organizer's PROFILE id,
   * what events.organizer_id holds. An admin has no profile (and no events of their own), so
   * they are refused here: their numbers are the platform ones, on the admin dashboard.
   */
  async function requireOrganizerId(
    actor: OrganizerDashboardActor,
  ): Promise<string> {
    if (!actor.permissions.has(PERMISSION.ANALYTICS_VIEW_EVENT)) {
      throw new ForbiddenError();
    }
    const organizerId =
      await deps.organizerVerification.assertVerifiedOrganizer(actor);
    if (!organizerId) throw new ForbiddenError();
    return organizerId;
  }

  return {
    /**
     * All the KPI cards in one answer. The three count queries do not depend on each other, so
     * they are sent together with Promise.all: the answer takes as long as the slowest, not the
     * sum, and the browser makes one request instead of one per card. If one fails, the whole
     * answer fails (a row of cards with a missing one would mislead more than an error).
     */
    async getKpis(actor: OrganizerDashboardActor): Promise<OrganizerKpisDto> {
      const organizerId = await requireOrganizerId(actor);
      const at = now();
      const weekStart = new Date(at.getTime() - 7 * DAY_MS);

      const [events, registrations, seats] = await Promise.all([
        deps.repository.countEventsByStatus(organizerId, at),
        deps.repository.countRegistrations(organizerId, weekStart),
        deps.repository.sumSeats(organizerId, at),
      ]);

      return {
        publishedEvents: events.published,
        draftEvents: events.draft,
        completedEvents: events.completed,
        registrations: registrations.total,
        registrationsThisWeek: registrations.thisWeek,
        // No event with a seat limit: nothing to measure, so null and not "0 %".
        seatsFilledPct:
          seats.capacity === 0
            ? null
            : Math.min(100, Math.round((seats.taken / seats.capacity) * 100)),
      };
    },

    /**
     * Registrations per day for the last 14 days (oldest first, a day with none as zero), and the
     * change against the 14 days before. ONE query reads both periods; the service splits them.
     */
    async getRegistrationsChart(
      actor: OrganizerDashboardActor,
    ): Promise<OrganizerRegistrationsChartDto> {
      const organizerId = await requireOrganizerId(actor);
      const dates = lastDays(now(), ORGANIZER_DASHBOARD_CHART_DAYS);
      const firstDay = dates[0];
      // The first day of the period before: as many days back again, from midnight IST.
      const since = new Date(
        dayStart(addDays(firstDay, -ORGANIZER_DASHBOARD_CHART_DAYS)),
      );

      const rows = await deps.repository.countRegistrationsByDay(
        organizerId,
        since,
      );

      const byDay = new Map(rows.map((row) => [row.date, row.total]));
      // yyyy-mm-dd strings compare in date order.
      const previous = rows
        .filter((row) => row.date < firstDay)
        .reduce((sum, row) => sum + row.total, 0);
      const days = dates.map((date) => ({ date, count: byDay.get(date) ?? 0 }));
      const current = days.reduce((sum, day) => sum + day.count, 0);

      return { days, changePct: changePercent(current, previous) };
    },

    /**
     * Ticket sales for the chosen range (default: the last 30 days): per IST day the money paid
     * for event tickets and how many tickets, with a zero for a day without a sale.
     */
    async getTicketSales(
      query: AnalyticsRangeQuery,
      actor: OrganizerDashboardActor,
    ): Promise<TicketSalesDto> {
      const organizerId = await requireOrganizerId(actor);
      const range = resolveAnalyticsRange(query, now());
      const rows = await deps.repository.sumTicketSalesByDay(
        organizerId,
        range.fromAt,
        range.toAt,
      );
      const byDay = new Map(rows.map((row) => [row.date, row]));
      const days = daysInRange(range.from, range.to).map((date) => ({
        date,
        amountCents: byDay.get(date)?.amountCents ?? 0,
        tickets: byDay.get(date)?.tickets ?? 0,
      }));
      return {
        from: range.from,
        to: range.to,
        days,
        totalCents: days.reduce((sum, day) => sum + day.amountCents, 0),
        totalTickets: days.reduce((sum, day) => sum + day.tickets, 0),
      };
    },

    /**
     * Registered against checked in, for the events that started in the range (the 8 most recent
     * that have begun), oldest first so the chart reads left to right in time.
     */
    async getAttendance(
      query: AnalyticsRangeQuery,
      actor: OrganizerDashboardActor,
    ): Promise<AttendanceDto> {
      const organizerId = await requireOrganizerId(actor);
      const at = now();
      const range = resolveAnalyticsRange(query, at);
      const rows = await deps.repository.countAttendanceByEvent(
        organizerId,
        range.fromAt,
        range.toAt,
        at,
        ANALYTICS_ATTENDANCE_EVENT_LIMIT,
      );
      return {
        from: range.from,
        to: range.to,
        // The query answers newest first (to keep the latest 8); the chart wants oldest first.
        events: [...rows].reverse().map((row) => ({
          ...row,
          // A check-in belongs to a registration, so this cannot happen; the clamp keeps the
          // contract (attended <= registered) even if the data is ever wrong.
          attended: Math.min(row.attended, row.registered),
        })),
      };
    },

    /**
     * Who took part in polls: the 5 polls with the most voters, and one "Other polls" slice for
     * the rest. Polls that opened in the range; a poll nobody voted in is not a slice.
     */
    async getPollParticipation(
      query: AnalyticsRangeQuery,
      actor: OrganizerDashboardActor,
    ): Promise<PollParticipationDto> {
      const organizerId = await requireOrganizerId(actor);
      const range = resolveAnalyticsRange(query, now());
      const rows = await deps.repository.countVotersByPoll(
        organizerId,
        range.fromAt,
        range.toAt,
      );
      const top = rows.slice(0, ANALYTICS_POLL_SLICE_LIMIT);
      const restVoters = rows
        .slice(ANALYTICS_POLL_SLICE_LIMIT)
        .reduce((sum, row) => sum + row.voters, 0);
      const slices = top.map((row) => ({
        label: row.question,
        voters: row.voters,
      }));
      if (restVoters > 0)
        slices.push({ label: "Other polls", voters: restVoters });
      return {
        from: range.from,
        to: range.to,
        slices,
        totalParticipations: slices.reduce(
          (sum, slice) => sum + slice.voters,
          0,
        ),
      };
    },

    /** "My events": the organizer's 5 events with the most registrations, most first. */
    async getTopEvents(
      actor: OrganizerDashboardActor,
    ): Promise<OrganizerTopEventDto[]> {
      const organizerId = await requireOrganizerId(actor);
      const at = now();
      const rows = await deps.repository.listTopEventsByRegistrations(
        organizerId,
        ORGANIZER_DASHBOARD_EVENT_LIMIT,
      );
      return rows.map((row) => toTopEventDto(row, at));
    },
  };
}

export type OrganizerDashboardService = ReturnType<
  typeof createOrganizerDashboardService
>;

export const organizerDashboardService = createOrganizerDashboardService({
  repository: organizerDashboardRepository,
  organizerVerification: organizerService,
});
