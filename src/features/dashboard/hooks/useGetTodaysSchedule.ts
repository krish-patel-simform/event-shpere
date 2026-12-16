"use client";

import { useCallback } from "react";
import { todaysAgenda, useGetMyAgenda } from "@/src/features/agenda";

/**
 * Gets today's sessions from the user's agenda. It reads the WHOLE agenda with the agenda feature's
 * own hook (the same query the agenda page uses, so the list is fetched once, and it is kept on the
 * device for offline use), then keeps the sessions of today's IST day: the first choice of each
 * clash, cancelled ones left out. `now` is passed in so the screen decides what "today" is.
 */
export function useGetTodaysSchedule(now: string) {
  const select = useCallback(
    (items: Parameters<typeof todaysAgenda>[0]) => todaysAgenda(items, now),
    [now],
  );
  return useGetMyAgenda({ select });
}
