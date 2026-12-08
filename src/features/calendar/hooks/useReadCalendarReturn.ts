"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  CALENDAR_CALLBACK_RESULTS,
  type CalendarCallbackResult,
} from "../schemas/calendar.schemas";
import { invalidateCalendarStatus } from "./calendar-cache";
import { useQueryClient } from "@tanstack/react-query";

const PARAM = "calendar";

/** The result word in the address, or null when it is missing or is not one of ours. */
export function readCalendarReturn(params: {
  get(name: string): string | null;
}): CalendarCallbackResult | null {
  const value = params.get(PARAM);
  return CALENDAR_CALLBACK_RESULTS.find((result) => result === value) ?? null;
}

/**
 * What the Google callback sends the person back with: `/my-agenda?calendar=connected` (or
 * `denied`, `failed`, `no_calendar_access`). It answers once, when the page opens, then removes
 * the parameter so a reload or a shared link does not show the message again. It also reads the
 * connection status again, because the callback just changed it. Needs a <Suspense> boundary
 * above it (useSearchParams).
 */
export function useReadCalendarReturn(): CalendarCallbackResult | null {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const queryClient = useQueryClient();
  const [result] = useState(() => readCalendarReturn(params));
  const present = params.has(PARAM);

  useEffect(() => {
    if (!present) return;
    void invalidateCalendarStatus(queryClient);
    router.replace(pathname);
  }, [present, router, pathname, queryClient]);

  return result;
}
