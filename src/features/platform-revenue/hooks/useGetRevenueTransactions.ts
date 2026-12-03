"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { revenueApiService } from "../api/revenue-api.service";
import type {
  RevenueLedgerLineDto,
  RevenueTransactionsMeta,
  RevenueTransactionsQuery,
} from "../schemas/revenue-transactions.schemas";
import { revenueQueryKeys } from "./revenue-cache";

/**
 * Gets one page of the platform's Stripe ledger in a range from OUR server, which asks Stripe. The
 * cursor (`after` or `before`) is part of the query, so each page is its own query: a new filter,
 * range or page starts with `isPending` and the skeleton, never the previous rows (no
 * `placeholderData`, on purpose). Default freshness (60 s).
 */
export function useGetRevenueTransactions(query: RevenueTransactionsQuery) {
  return useQuery<
    { items: RevenueLedgerLineDto[]; meta: RevenueTransactionsMeta },
    ApiError
  >({
    queryKey: revenueQueryKeys.transactions(query),
    queryFn: () => revenueApiService.listTransactions(query),
    retry: false,
  });
}
