/** One place for the key of the attendee dashboard's own request (its other blocks reuse other features' queries). */
export const attendeeDashboardQueryKeys = {
  all: ["attendee-dashboard"] as const,
  kpis: ["attendee-dashboard", "kpis"] as const,
};
