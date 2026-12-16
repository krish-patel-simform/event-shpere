/** One place for the keys of the speaker dashboard's three blocks. */
export const speakerDashboardQueryKeys = {
  all: ["speaker-dashboard"] as const,
  kpis: ["speaker-dashboard", "kpis"] as const,
  registrationsChart: ["speaker-dashboard", "registrations-chart"] as const,
  todos: ["speaker-dashboard", "todos"] as const,
};
