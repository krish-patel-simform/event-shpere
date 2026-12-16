"use client";

import { useGetOrganizerRegistrationsChart } from "../../hooks/useGetOrganizerRegistrationsChart";
import { DailyRegistrationsChart } from "./DailyRegistrationsChart";

/** The registrations chart with its own request, independent of the other blocks. */
export function OrganizerChartBlock() {
  const { data, isPending, isError, error, refetch } =
    useGetOrganizerRegistrationsChart();

  return (
    <DailyRegistrationsChart
      data={data}
      isLoading={isPending}
      error={isError ? error.message : null}
      onRetry={() => void refetch()}
    />
  );
}
