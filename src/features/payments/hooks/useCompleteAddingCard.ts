"use client";

import { useMutation } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { paymentApiService } from "../api/payment-api.service";
import type { CompleteSetupResponse } from "../schemas/payment-method.schema";

/**
 * Called once Stripe confirmed the card: the server checks it is not a copy of a card already
 * saved. The page reloads the list itself afterwards, whatever the answer.
 */
export function useCompleteAddingCard() {
  return useMutation<CompleteSetupResponse, ApiError, string>({
    mutationFn: (setupIntentId) =>
      paymentApiService.completeAddingCard(setupIntentId),
  });
}
