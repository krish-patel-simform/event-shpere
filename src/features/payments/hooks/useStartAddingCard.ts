"use client";

import { useMutation } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { paymentApiService } from "../api/payment-api.service";
import type { SetupIntentResponse } from "../schemas/payment-method.schema";

/**
 * Asks the server for a new SetupIntent: answers the one-time `clientSecret` for the card form.
 * Not cached on purpose: every click is a fresh setup, and the secret is never stored.
 */
export function useStartAddingCard() {
  return useMutation<SetupIntentResponse, ApiError, void>({
    mutationFn: () => paymentApiService.startAddingCard(),
  });
}
