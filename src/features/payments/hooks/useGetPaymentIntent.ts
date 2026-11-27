"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { paymentApiService } from "../api/payment-api.service";
import type { PaymentIntentDto } from "../schemas/payment-checkout.schemas";
import { paymentQueryKeys } from "./payment-cache";

/**
 * Gets the one-time key (`clientSecret`) Stripe.js needs to take the card for this payment. The
 * server starts the Stripe payment the first time and hands back the SAME one afterwards, so
 * asking again (a refresh, React's double effect in development) never creates a second payment.
 *
 * It is a query only for its loading and error states. The key is a credential for ONE payment,
 * so it is kept as little as possible: never refetched by itself, and dropped the moment the page
 * is left (`gcTime: 0`). Only turn it on while the buyer can still pay.
 */
export function useGetPaymentIntent(paymentId: string, enabled: boolean) {
  return useQuery<PaymentIntentDto, ApiError>({
    queryKey: paymentQueryKeys.paymentIntent(paymentId),
    queryFn: () => paymentApiService.createPaymentIntent(paymentId),
    enabled,
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  });
}
