"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { earningsApiService } from "../api/earnings-api.service";
import type {
  EarningsEventsMeta,
  EarningsEventsQuery,
  EventEarningsDto,
} from "../schemas/earnings-events.schemas";
import { earningsQueryKeys } from "./earnings-cache";

/**
 * Gets one page of the signed-in organizer's "Earnings by event" from OUR server (their payments
 * and refunds; no Stripe call), with the total number of matching events and the Total row.
 * `isPending` until it arrives, so the table shows its skeleton.
 *
 * A new period, search, page or page size is a new query: it starts with `isPending` and the
 * skeleton, never the previous rows (no `placeholderData`, on purpose). Default freshness (60 s),
 * so going back to a page you saw a moment ago shows it at once; the overview's Refresh button
 * reads these again.
 */
export function useGetEarningsEvents(query: EarningsEventsQuery) {
  return useQuery<
    { items: EventEarningsDto[]; meta: EarningsEventsMeta },
    ApiError
  >({
    queryKey: earningsQueryKeys.eventsPage(query),
    queryFn: () => earningsApiService.listEventEarnings(query),
    retry: false,
  });
}
