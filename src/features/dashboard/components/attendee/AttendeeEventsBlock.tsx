"use client";

import { useState } from "react";
import { useGetAttendeeUpcomingEvents } from "../../hooks/useGetAttendeeUpcomingEvents";
import { eventsToList } from "../../utils/attendee-event";
import { MyEventsCard } from "./MyEventsCard";

/** How many events "My events" lists at most. The tickets page shows the rest. */
const EVENT_LIMIT = 5;

/**
 * "My events" with the request it shares with the banner (same hook, same query: one call). It
 * shows a skeleton until the answer arrives, so the "Happening now" badge, which depends on the
 * clock, is never printed by the server.
 */
export function AttendeeEventsBlock() {
  const { data, isPending, isError, error, refetch } =
    useGetAttendeeUpcomingEvents();
  const [now] = useState(() => new Date().toISOString());

  return (
    <MyEventsCard
      tickets={data ? eventsToList(data.items, EVENT_LIMIT) : []}
      now={now}
      isLoading={isPending}
      error={isError ? error.message : null}
      onRetry={() => void refetch()}
    />
  );
}
