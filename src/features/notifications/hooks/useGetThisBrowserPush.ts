"use client";

import { useQuery } from "@tanstack/react-query";
import {
  readThisBrowserPush,
  type ThisBrowserPush,
} from "../../../core/pwa/push-device";
import { pushQueryKeys } from "./push-cache";

/**
 * What THIS browser says about push: supported, worker running, permission, subscribed, which
 * server row it remembers. It is a query (not state set in an effect) so it is read again when the
 * person comes back to the tab: they may have changed the site's permission in the browser's
 * settings. It reads the browser only; it cannot fail.
 */
export function useGetThisBrowserPush() {
  return useQuery<ThisBrowserPush>({
    queryKey: pushQueryKeys.browser,
    queryFn: readThisBrowserPush,
    // The answer comes from the browser, not a server, and must be fresh whenever it is shown.
    staleTime: 0,
  });
}
