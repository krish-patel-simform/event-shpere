"use client";

import { useMutation } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { paymentApiService, type StripeLink } from "../api/payment-api.service";

/**
 * Asks for a short-lived link to the organizer's own Stripe dashboard. 409 ONBOARDING_INCOMPLETE
 * while setup is unfinished. Call `mutate()`, then send the browser to `data.url`.
 */
export function useOpenPayoutDashboard() {
  return useMutation<StripeLink, ApiError, void>({
    mutationFn: () => paymentApiService.createPayoutDashboardLink(),
  });
}
