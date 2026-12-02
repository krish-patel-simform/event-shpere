import type { OverviewPeriod } from "../schemas/earnings-overview.schemas";

/** One place for the keys of this feature's server data. */
export const earningsQueryKeys = {
  all: ["earnings"] as const,
  /** The period is in the key: a new period is a new read. */
  overview: (period: OverviewPeriod) =>
    ["earnings", "overview", period] as const,
};
