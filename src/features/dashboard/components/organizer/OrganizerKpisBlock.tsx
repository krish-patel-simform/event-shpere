"use client";

import { useGetOrganizerKpis } from "../../hooks/useGetOrganizerKpis";
import { OrganizerKpiCards } from "./OrganizerKpiCards";

/**
 * The KPI cards with their own request: ONE call for all the cards (the server counts them
 * together), sent at the same moment as the chart and "My events".
 */
export function OrganizerKpisBlock() {
  const { data, isPending, isError, error, refetch } = useGetOrganizerKpis();

  return (
    <OrganizerKpiCards
      kpis={data}
      isLoading={isPending}
      error={isError ? error.message : null}
      onRetry={() => void refetch()}
    />
  );
}
