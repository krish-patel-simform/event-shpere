"use client";

import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { isNetworkError } from "../../../core/api-client/network-error";
import { useOnReconnect } from "../../../core/network/use-on-reconnect";
import { authApiService } from "../api/auth-api.service";
import { authQueryKeys } from "./useMe";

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
 * While the server cannot be reached (`/api/auth/me` failed with no answer at all), asks ONCE when
 * the browser goes back online (useOnReconnect), so the "You're offline" notice goes away by itself.
 * There is no timer: while the browser is offline nothing can pass, and a timer would only fill the
 * network log with failed requests. (A server that is down while the browser still says "online"
 * fires no event; the window regaining focus and the user's own actions ask again.)
 *
 * The check is made WITHOUT the query. A query that never had data goes back to "pending" the moment
 * it is fetched again, and the whole signed-in shell (which waits for that query) would be replaced
 * by its loading skeleton for the length of the check. So the query is left alone while nothing
 * answers, and gets the answer only once there is one:
 * - the user: put straight into the cache (no second request);
 * - any other answer, e.g. a 401 for a guest: the query asks again, so its error state is real.
 *
 * Use it in ONE place (the shell), not in every component that reads the user.
 */
export function useRetryMeWhileUnreachable(unreachable: boolean) {
  const queryClient = useQueryClient();

  // Whether the shell still wants an answer: false once the server is reachable again, and once the
  // component is gone (an answer that arrives later must not be written).
  const wantedRef = useRef(unreachable);
  useEffect(() => {
    wantedRef.current = unreachable;
  });
  useEffect(
    () => () => {
      wantedRef.current = false;
    },
    [],
  );
  // A weak connection can leave a check hanging: never stack them.
  const checkingRef = useRef(false);

  useOnReconnect(() => {
    if (!wantedRef.current || checkingRef.current) return;
    checkingRef.current = true;
    void (async () => {
      try {
        const me = await authApiService.getMe();
        if (wantedRef.current) queryClient.setQueryData(authQueryKeys.me, me);
      } catch (error) {
        if (!wantedRef.current || isNetworkError(error)) return;
        await queryClient.refetchQueries({ queryKey: authQueryKeys.me });
      } finally {
        checkingRef.current = false;
      }
    })();
  });
}
