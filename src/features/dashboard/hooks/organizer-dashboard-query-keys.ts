/** One place for the keys of the organizer dashboard's three blocks. */
export const organizerDashboardQueryKeys = {
  all: ["organizer-dashboard"] as const,
  kpis: ["organizer-dashboard", "kpis"] as const,
  registrationsChart: ["organizer-dashboard", "registrations-chart"] as const,
  publishReadiness: ["organizer-dashboard", "publish-readiness"] as const,
  topEvents: ["organizer-dashboard", "top-events"] as const,
  // The analytics widgets: the range is part of the key, so a new range is a new query (the
  // widget shows its skeleton, never the previous range's numbers). No range = the default.
  ticketSales: (from?: string, to?: string) =>
    ["organizer-dashboard", "ticket-sales", from ?? null, to ?? null] as const,
  attendance: (from?: string, to?: string) =>
    ["organizer-dashboard", "attendance", from ?? null, to ?? null] as const,
  pollParticipation: (from?: string, to?: string) =>
    [
      "organizer-dashboard",
      "poll-participation",
      from ?? null,
      to ?? null,
    ] as const,
};
