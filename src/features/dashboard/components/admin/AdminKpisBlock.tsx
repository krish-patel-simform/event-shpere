"use client";

import { useGetAdminKpis } from "../../hooks/useGetAdminKpis";
import { AdminKpiCards } from "./AdminKpiCards";

/**
 * The KPI cards with their own request: ONE call for all five cards (the server counts them
 * together), sent at the same moment as the approval queue and the upcoming events.
 */
export function AdminKpisBlock() {
  const { data, isPending, isError, error, refetch } = useGetAdminKpis();

  return (
    <AdminKpiCards
      kpis={data}
      isLoading={isPending}
      error={isError ? error.message : null}
      onRetry={() => void refetch()}
    />
  );
}
