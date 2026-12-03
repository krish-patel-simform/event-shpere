"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { earningsApiService } from "../api/earnings-api.service";
import type {
  EarningsLedgerLineDto,
  EarningsTransactionsMeta,
  EarningsTransactionsQuery,
} from "../schemas/earnings-transactions.schemas";
import { earningsQueryKeys } from "./earnings-cache";

/**
 * Gets one page of the signed-in organizer's own Stripe ledger from OUR server, which asks Stripe.
 * The cursor (`after` or `before`) is part of the query, so each page is its own query: a new
 * filter, period or page starts with `isPending` and the skeleton, never the previous rows (no
 * `placeholderData`, on purpose). Default freshness (60 s). `isError` is also what a Stripe outage
 * looks like (the server answers 503 rather than an empty list).
 */
export function useGetEarningsTransactions(query: EarningsTransactionsQuery) {
  return useQuery<
    { items: EarningsLedgerLineDto[]; meta: EarningsTransactionsMeta },
    ApiError
  >({
    queryKey: earningsQueryKeys.transactions(query),
    queryFn: () => earningsApiService.listTransactions(query),
    retry: false,
  });
}
