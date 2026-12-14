"use client";

import { useQuery } from "@tanstack/react-query";
import { eventApiService } from "../../events";
import { organizerApiService } from "../../organizer";

/** The server's own cap on a page of either list. */
const OPTIONS_PAGE_SIZE = 50;

export type SessionFilterOption = { id: string; label: string };

const byLabel = (a: SessionFilterOption, b: SessionFilterOption) =>
  a.label.localeCompare(b.label);

/**
 * The choices of the Event and Organizer selects on the admin's "Manage sessions". They come from
 * the two APIs that already list them (the events API, which gives an admin every event, and the
 * organizers API), asked together with Promise.all so neither waits for the other. This is its
 * own query, apart from the session list: the page shows the sessions as soon as they are in, and
 * a select just has fewer choices until these arrive (or if they fail).
 *
 * Each list is one page of at most 50 (the servers' own cap); the choices are sorted by name here
 * because neither API sorts by name.
 */
export function useGetSessionFilterOptions() {
  return useQuery({
    queryKey: ["sessions", "filter-options"] as const,
    queryFn: async () => {
      const [events, organizers] = await Promise.all([
        eventApiService.listMine({
          status: "all",
          sort: "soonest",
          pageSize: OPTIONS_PAGE_SIZE,
        }),
        organizerApiService.list({ pageSize: OPTIONS_PAGE_SIZE }),
      ]);
      return {
        events: events.items
          .map((event) => ({ id: event.id, label: event.title }))
          .sort(byLabel),
        organizers: organizers.items
          .map((organizer) => ({
            id: organizer.id,
            label: organizer.organizationName,
          }))
          .sort(byLabel),
      };
    },
  });
}
