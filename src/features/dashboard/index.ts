// Client-safe public API of the dashboard feature: the signed-in area's shell (side menu and
// top bar) and the dashboard content. Other code imports from here, not from the internals.
export { DashboardSession } from "./components/DashboardSession";
export { DashboardHome } from "./components/DashboardHome";
export {
  DashboardShell,
  type DashboardUser,
} from "./components/DashboardShell";
export {
  OrganizerReviewStatus,
  type OrganizerApplication,
} from "./components/OrganizerReviewStatus";
// The admin dashboard's API contract: one schema per block, read by one route each.
export {
  ADMIN_DASHBOARD_DEFAULT_PERIOD_DAYS,
  ADMIN_DASHBOARD_LIST_LIMIT,
  ADMIN_DASHBOARD_PERIODS,
  ADMIN_DASHBOARD_SIGNUP_WEEKS,
  accountsByRoleSchema,
  adminChartsSchema,
  adminKpisQuerySchema,
  adminKpisSchema,
  adminPendingOrganizersMetaSchema,
  adminPendingOrganizersResponseSchema,
  adminUpcomingEventsResponseSchema,
  eventsByStatusSchema,
  pendingOrganizerSchema,
  upcomingEventSchema,
  weeklySignupsSchema,
  type AdminChartsDto,
  type AdminKpisDto,
  type AdminKpisQuery,
  type AdminKpisRequest,
  type AdminPendingOrganizersMeta,
  type EventStatus,
  type EventStatusCounts,
  type PendingOrganizerDto,
  type RoleCounts,
  type UpcomingEventDto,
  type WeeklySignups,
} from "./schemas/admin-dashboard.schemas";
// The organizer dashboard's API contract: one schema per block, read by one route each.
export {
  ORGANIZER_DASHBOARD_CHART_DAYS,
  ORGANIZER_DASHBOARD_EVENT_LIMIT,
  dailyRegistrationsSchema,
  organizerEventStatusSchema,
  organizerKpisSchema,
  organizerRegistrationsChartSchema,
  organizerTopEventSchema,
  organizerTopEventsResponseSchema,
  type DailyRegistrations,
  type OrganizerEventStatus,
  type OrganizerKpisDto,
  type OrganizerRegistrationsChartDto,
  type OrganizerTopEventDto,
} from "./schemas/organizer-dashboard.schemas";
// The organizer's analytics widgets (ticket sales, attendance, poll participation) and the date
// range they share.
export {
  ANALYTICS_ATTENDANCE_EVENT_LIMIT,
  ANALYTICS_DEFAULT_RANGE_DAYS,
  ANALYTICS_MAX_RANGE_DAYS,
  ANALYTICS_POLL_SLICE_LIMIT,
  analyticsRangeQuerySchema,
  attendanceSchema,
  eventAttendanceSchema,
  pollParticipationSchema,
  pollSliceSchema,
  ticketSalesDaySchema,
  ticketSalesSchema,
  type AnalyticsRangeQuery,
  type AnalyticsRangeRequest,
  type AttendanceDto,
  type EventAttendance,
  type PollParticipationDto,
  type PollSlice,
  type TicketSalesDay,
  type TicketSalesDto,
} from "./schemas/organizer-analytics.schemas";
// The attendee dashboard's API contract (its KPI cards).
export {
  attendeeKpisSchema,
  type AttendeeKpisDto,
} from "./schemas/attendee-dashboard.schemas";
// The speaker dashboard's API contract: one schema per block, read by one route each.
export {
  SPEAKER_DASHBOARD_CHART_DAYS,
  SPEAKER_DASHBOARD_TODO_LIMIT,
  speakerKpisSchema,
  speakerRegistrationPointSchema,
  speakerRegistrationsChartSchema,
  speakerTodoSchema,
  speakerTodosResponseSchema,
  type SpeakerKpisDto,
  type SpeakerRegistrationPoint,
  type SpeakerRegistrationsChartDto,
  type SpeakerTodoDto,
} from "./schemas/speaker-dashboard.schemas";
// Role home screens. Each one loads its own data, block by block.
export { AttendeeHome } from "./components/attendee/AttendeeHome";
export { SpeakerHome } from "./components/speaker/SpeakerHome";
export { OrganizerHome } from "./components/organizer/OrganizerHome";
