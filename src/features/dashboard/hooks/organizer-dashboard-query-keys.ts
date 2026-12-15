/** One place for the keys of the organizer dashboard's three blocks. */
export const organizerDashboardQueryKeys = {
  all: ["organizer-dashboard"] as const,
  kpis: ["organizer-dashboard", "kpis"] as const,
  registrationsChart: ["organizer-dashboard", "registrations-chart"] as const,
  publishReadiness: ["organizer-dashboard", "publish-readiness"] as const,
  topEvents: ["organizer-dashboard", "top-events"] as const,
};
