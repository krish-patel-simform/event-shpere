"use client";

import { useGetAdminCharts } from "../../hooks/useGetAdminCharts";
import { AdminCharts } from "./AdminCharts";

/**
 * The sign-ups chart and the two breakdowns with their own request: ONE call for the three,
 * sent at the same moment as the KPI cards, the approval queue and the upcoming events.
 */
export function AdminChartsBlock() {
  const { data, isPending, isError, error, refetch } = useGetAdminCharts();

  return (
    <AdminCharts
      charts={data}
      isLoading={isPending}
      error={isError ? error.message : null}
      onRetry={() => void refetch()}
    />
  );
}
