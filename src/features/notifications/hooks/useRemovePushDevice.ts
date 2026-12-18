"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../../core/api-client/base-api.service";
import {
  clearStoredDeviceId,
  readStoredDeviceId,
  removeBrowserSubscription,
} from "../../../core/pwa/push-device";
import { pushApiService } from "../api/push-api.service";
import { invalidatePush } from "./push-cache";

/**
 * Removes a push device (route DELETE /me/push-subscriptions/[id]). Variable: the device's id, or
 * null for "this browser, whose row this browser no longer remembers" (it only unsubscribes).
 *
 * When the device is THIS browser, the browser is unsubscribed first: that is what actually stops
 * the notifications, and it works with no network. Then the server is asked to forget it. For this
 * device that last step is best effort: a row left behind dies by itself (the push service answers
 * "gone" and the worker switches it off). For another device a failure is shown, except a 404
 * ("already gone"), which is what the person wanted anyway.
 */
export function useRemovePushDevice() {
  const queryClient = useQueryClient();
  return useMutation<void, ApiError, string | null>({
    mutationFn: async (id) => {
      const isThisBrowser = id === null || id === readStoredDeviceId();
      if (isThisBrowser) {
        await removeBrowserSubscription();
        clearStoredDeviceId();
      }
      if (id === null) return;

      try {
        await pushApiService.remove(id);
      } catch (error) {
        const alreadyGone = error instanceof ApiError && error.status === 404;
        if (!alreadyGone && !isThisBrowser) throw error;
      }
    },
    onSettled: () => invalidatePush(queryClient),
  });
}
