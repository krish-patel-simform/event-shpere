"use client";

import { useGetOrganizerTopEvents } from "../../hooks/useGetOrganizerTopEvents";
import { OrganizerEventsCard } from "./OrganizerEventsCard";

/** "My events" with its own request, independent of the other blocks. */
export function OrganizerEventsBlock() {
  const { data, isPending, isError, error, refetch } =
    useGetOrganizerTopEvents();

  return (
    <OrganizerEventsCard
      events={data ?? []}
      isLoading={isPending}
      error={isError ? error.message : null}
      onRetry={() => void refetch()}
    />
  );
}
