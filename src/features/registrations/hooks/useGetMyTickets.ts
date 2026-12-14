"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { PERSIST_MAX_AGE_MS } from "../../../core/pwa/query-persistence";
import {
  registrationApiService,
  type ListMyTicketsParams,
} from "../api/registration-api.service";
import { registrationQueryKeys } from "./registration-cache";

/**
 * One page of the signed-in user's tickets (route 4). A new tab, status or page is a new query:
 * it is `isPending` until its own rows arrive, so the page shows the skeleton and never the rows
 * of the previous query (no `placeholderData` on purpose).
 */
export function useGetMyTickets(params: ListMyTicketsParams) {
  return useQuery<
    Awaited<ReturnType<typeof registrationApiService.listMyTickets>>,
    ApiError
  >({
    queryKey: registrationQueryKeys.ticketList(params),
    queryFn: () => registrationApiService.listMyTickets(params),
    // Kept on the device (see ticketsPersistRule): not forgotten from memory before the stored copy
    // expires, or the next save would drop it from the store.
    gcTime: PERSIST_MAX_AGE_MS,
    // If this page is opened offline and these tickets were never stored on the device, the offline
    // message says so ("Your tickets aren't saved on this device yet") instead of the general text.
    meta: { offlineSubject: "tickets" },
  });
}
