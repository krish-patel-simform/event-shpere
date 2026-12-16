"use client";

import { useGetMyTickets } from "@/src/features/registrations";

/** How many upcoming tickets the dashboard asks for (cancelled ones are dropped from them after). */
const PAGE_SIZE = 10;

/**
 * Gets the user's upcoming tickets with the registrations feature's own call
 * (GET /api/me/registrations): events that have not ended, soonest first. It asks for every
 * status, because a ticket for an event the organizer cancelled must still show ("Event
 * cancelled"); the cards drop the rest (a ticket the user cancelled themself). The banner and "My
 * events" both use this hook with the same query, so React Query sends ONE request for the two.
 */
export function useGetAttendeeUpcomingEvents() {
  return useGetMyTickets({
    when: "upcoming",
    status: "all",
    pageSize: PAGE_SIZE,
  });
}
