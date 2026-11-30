"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { paymentApiService } from "../api/payment-api.service";
import { paymentQueryKeys } from "./payment-cache";

/** Removes one saved card, then reloads the list (also after a 404: the card is gone either way). */
export function useRemoveSavedCard() {
  const queryClient = useQueryClient();
  return useMutation<void, ApiError, string>({
    mutationFn: (cardId) => paymentApiService.removeSavedCard(cardId),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: paymentQueryKeys.savedCards }),
  });
}
