"use client";

import { useState } from "react";
import { useMe } from "@/src/features/auth";
import { useGetAttendeeUpcomingEvents } from "../../hooks/useGetAttendeeUpcomingEvents";
import { currentOrNextTicket } from "../../utils/attendee-event";
import { AttendeeHero } from "./AttendeeHero";

/**
 * The banner with its own data: the event the person is at now, else the next one. It shares the
 * tickets request with "My events" (same hook, same query: one call), and the signed-in user was
 * loaded by the dashboard shell already, so the greeting needs no request of its own.
 */
export function AttendeeHeroBlock() {
  const tickets = useGetAttendeeUpcomingEvents();
  const me = useMe({ refetchOnMount: false });
  // "Now" is taken once. The block shows a skeleton until the tickets arrive, so the server and
  // the browser never print two different times.
  const [now] = useState(() => new Date().toISOString());

  return (
    <AttendeeHero
      firstName={me.data?.firstName ?? null}
      ticket={
        tickets.data ? currentOrNextTicket(tickets.data.items, now) : null
      }
      now={now}
      isLoading={tickets.isPending}
      error={tickets.isError ? tickets.error.message : null}
      onRetry={() => void tickets.refetch()}
    />
  );
}
