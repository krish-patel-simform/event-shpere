"use client";

import { useState } from "react";
import { useGetTodaysSchedule } from "../../hooks/useGetTodaysSchedule";
import { MyScheduleCard } from "./MyScheduleCard";

/**
 * "My schedule" with its own data: today's sessions from the user's agenda. The agenda request is
 * the one the agenda page uses (kept on the device for offline use). The block shows a skeleton
 * until it arrives, so the day, which depends on the clock, is never printed by the server.
 */
export function AttendeeScheduleBlock() {
  const [now] = useState(() => new Date().toISOString());
  const { data, isPending, isError, error, refetch } =
    useGetTodaysSchedule(now);

  return (
    <MyScheduleCard
      sessions={data ?? []}
      now={now}
      isLoading={isPending}
      error={isError ? error.message : null}
      onRetry={() => void refetch()}
    />
  );
}
