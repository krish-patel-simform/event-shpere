import type { QueryClient } from "@tanstack/react-query";

/** One place for the keys of the calendar feature. */
export const calendarQueryKeys = {
  /** Is the Google Calendar connected, and as whom. */
  status: ["calendar", "status"] as const,
};

/** After anything that can change the connection (connect, disconnect, a refused token). */
export function invalidateCalendarStatus(
  queryClient: QueryClient,
): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: calendarQueryKeys.status });
}
