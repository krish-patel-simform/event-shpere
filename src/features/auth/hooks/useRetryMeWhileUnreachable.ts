"use client";

import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { isNetworkError } from "../../../core/api-client/network-error";
import { authApiService } from "../api/auth-api.service";
import { authQueryKeys } from "./useMe";

/** How often "is the server back?" is asked while it cannot be reached. */
export const NETWORK_RETRY_MS = 5_000;

/**
 * Asks the server about the user ONCE, with no retries, and keeps the query's data either way.
 *
 * For right after the signed-in person was restored from the device because the server did not
 * answer: we already know it is unreachable, and the usual retries (1 s, then 2 s) would only delay
 * the "You're offline" notice and the disabled buttons by seconds. A failure leaves the restored user
 * in the cache with the network error on the query (the usual "known user, no connection" state);
 * an answer replaces them. Never rejects.
 */
export async function askMeOnceWithoutRetry(
  queryClient: QueryClient,
): Promise<void> {
  try {
    await queryClient.fetchQuery({
      queryKey: authQueryKeys.me,
      queryFn: authApiService.getMe,
      retry: false,
      staleTime: 0,
    });
  } catch {
    // The failure is on the query now, which is what the shell reads.
  }
}

/**
 * While the server cannot be reached (`/api/auth/me` failed with no answer at all), asks again every
 * few seconds, so the "You're offline" notice goes away BY ITSELF when it can. The browser's
 * "online" event is no help: a weak or dead connection never fires it.
 *
 * The check is made WITHOUT the query. A query that never had data goes back to "pending" the moment
 * it is fetched again, and the whole signed-in shell (which waits for that query) would be replaced
 * by its loading skeleton for the length of every check: a blank screen every few seconds. So the
 * query is left alone while nothing answers, and gets the answer only once there is one:
 * - the user: put straight into the cache (no second request);
 * - any other answer, e.g. a 401 for a guest: the query asks again, so its error state is real.
 *
 * Use it in ONE place (the shell), not in every component that reads the user.
 */
export function useRetryMeWhileUnreachable(unreachable: boolean) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!unreachable) return;
    let stopped = false;
    // A weak connection can leave a check hanging for longer than the interval: never stack them.
    let checking = false;

    const check = async () => {
      if (checking) return;
      checking = true;
      try {
        const me = await authApiService.getMe();
        if (!stopped) queryClient.setQueryData(authQueryKeys.me, me);
      } catch (error) {
        if (stopped || isNetworkError(error)) return;
        await queryClient.refetchQueries({ queryKey: authQueryKeys.me });
      } finally {
        checking = false;
      }
    };

    const timer = setInterval(() => void check(), NETWORK_RETRY_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [unreachable, queryClient]);
}
