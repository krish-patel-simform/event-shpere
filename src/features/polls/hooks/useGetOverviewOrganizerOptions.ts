"use client";

import { useQuery } from "@tanstack/react-query";
import { organizerApiService } from "../../organizer";

/** The server's own cap on a page of organizers. */
const OPTIONS_PAGE_SIZE = 50;

/**
 * The choices of the admin's Organizer select on the polls overview, from the organizers API that
 * already lists them (one page of at most 50, sorted by name here because that API does not sort
 * by name). Only the admin has the select, so only the admin asks (`enabled`): the organizers
 * API is closed to everyone else.
 */
export function useGetOverviewOrganizerOptions(enabled: boolean) {
  return useQuery({
    queryKey: ["polls", "overview-organizers"] as const,
    queryFn: async () => {
      const { items } = await organizerApiService.list({
        pageSize: OPTIONS_PAGE_SIZE,
      });
      return items
        .map((organizer) => ({
          id: organizer.id,
          name: organizer.organizationName,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },
    enabled,
  });
}
