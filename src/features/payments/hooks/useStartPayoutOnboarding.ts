"use client";

import { useMutation } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { paymentApiService, type StripeLink } from "../api/payment-api.service";

/**
 * Asks for a Stripe onboarding URL (creating the account the first time). Every call returns a
 * NEW single-use URL, so "Continue", "Fix" and "Get a new link" all use this. Call `mutate()`,
 * then send the browser to `data.url`. The URL is never kept in the cache.
 */
export function useStartPayoutOnboarding() {
  return useMutation<StripeLink, ApiError, void>({
    mutationFn: () => paymentApiService.startPayoutOnboarding(),
  });
}
