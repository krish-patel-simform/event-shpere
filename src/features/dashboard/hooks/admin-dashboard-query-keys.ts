/** One place for the keys, so a decision can refresh exactly the blocks it changes. */
export const adminDashboardQueryKeys = {
  all: ["admin-dashboard"] as const,
  /** One key per period: 7, 30 and 90 days are different answers. */
  kpis: (periodDays?: number) =>
    ["admin-dashboard", "kpis", periodDays ?? "default"] as const,
  charts: ["admin-dashboard", "charts"] as const,
  pendingOrganizers: ["admin-dashboard", "pending-organizers"] as const,
  upcomingEvents: ["admin-dashboard", "upcoming-events"] as const,
};
