"use client";

import { useQuery } from "@tanstack/react-query";
import { eventApiService } from "../api/event-api.service";
import type { PublicEventDetailDto } from "../schemas/event-public.schemas";
import { eventQueryKeys } from "./event-cache";

/**
 * Gets one event's public page by its link (an unknown or draft event is a 404 error).
 *
 * `initialEvent` is the copy the server already loaded for this very request (page.tsx). It fills
 * the cache, so the first paint has the event and no API call is made on mount: the app-wide
 * staleTime (60 s) counts it as fresh. After that, everything is as before: a registration or a
 * cancellation invalidates the key and refetches, and the page can still refetch by itself.
 * It is undefined when the server found no public event (a draft, an unknown link, or the server
 * failed), and then the hook asks the API as usual and shows its error or not-found state.
 */
export function useGetPublicEvent(
  slug: string,
  initialEvent?: PublicEventDetailDto,
) {
  return useQuery({
    queryKey: eventQueryKeys.publicDetail(slug),
    queryFn: () => eventApiService.getPublic(slug),
    initialData: initialEvent,
    // Public data may be answered by the service worker's saved copy, even when the browser says
    // it is offline. "online" (the default) would not even send the request. "offlineFirst" sends
    // it once, so the worker can answer, and shows an error if nothing does.
    networkMode: "offlineFirst",
  });
}
