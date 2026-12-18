"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import {
  storeDeviceId,
  subscribeThisBrowser,
  type SubscribeOutcome,
} from "../../../core/pwa/push-device";
import { pushApiService } from "../api/push-api.service";
import type { PushDeviceDto } from "../schemas/push-subscription.schema";
import { invalidatePush } from "./push-cache";

/**
 * How enabling ended. "enabled" is the only success; every other status is something the card
 * explains in words (it is an answer, not an error: nothing failed, the person or the browser said no).
 */
export type EnablePushResult =
  | { status: "enabled"; device: PushDeviceDto }
  | { status: Exclude<SubscribeOutcome["status"], "subscribed"> }
  /** The public key is missing from this build (NEXT_PUBLIC_VAPID_PUBLIC_KEY). */
  | { status: "not-configured" };

/**
 * "Enable push on this device". Call `mutate()` from a click handler only: the permission prompt
 * must come from a click.
 *
 *   1. ask the permission and subscribe the browser (core/pwa/push-device),
 *   2. send the subscription to POST /me/push-subscriptions,
 *   3. remember the device id the server answered with, so the list can say "this device".
 *
 * A failure of step 2 is an ApiError (the browser is then subscribed but the server does not know
 * it; pressing the button again repeats step 2 with the same subscription).
 */
export function useEnablePush() {
  const queryClient = useQueryClient();
  return useMutation<EnablePushResult, ApiError, void>({
    mutationFn: async () => {
      // Read here, as a literal: Next.js builds only `process.env.NEXT_PUBLIC_X` written like this
      // into the browser code.
      const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!publicKey) return { status: "not-configured" };

      const outcome = await subscribeThisBrowser(publicKey);
      if (outcome.status !== "subscribed") return { status: outcome.status };

      const device = await pushApiService.subscribe(outcome.subscription);
      storeDeviceId(device.id);
      return { status: "enabled", device };
    },
    onSettled: () => invalidatePush(queryClient),
  });
}
