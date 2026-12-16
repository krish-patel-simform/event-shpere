"use client";

import { useGetAttendeeKpis } from "../../hooks/useGetAttendeeKpis";
import { AttendeeKpiCards } from "./AttendeeKpiCards";

/** The KPI cards with their own request: ONE call for all the cards (the server counts them together). */
export function AttendeeKpisBlock() {
  const { data, isPending, isError, error, refetch } = useGetAttendeeKpis();

  return (
    <AttendeeKpiCards
      kpis={data}
      isLoading={isPending}
      error={isError ? error.message : null}
      onRetry={() => void refetch()}
    />
  );
}
