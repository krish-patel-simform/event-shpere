"use client";

import { useGetUpcomingEvents } from "../../hooks/useGetUpcomingEvents";
import { ADMIN_ROUTES } from "../../nav-items";
import { UpcomingEventsCard } from "./UpcomingEventsCard";

/** "Upcoming events" with its own request, like the approval queue: independent of the rest. */
export function UpcomingEventsBlock() {
  const { data, isPending, isError, error, refetch } = useGetUpcomingEvents();

  return (
    <UpcomingEventsCard
      events={data ?? []}
      viewAllHref={ADMIN_ROUTES.events}
      isLoading={isPending}
      error={isError ? error.message : null}
      onRetry={() => void refetch()}
    />
  );
}
