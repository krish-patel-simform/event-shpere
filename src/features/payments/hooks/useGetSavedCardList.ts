"use client";

import { useQuery } from "@tanstack/react-query";
import type { ApiError } from "../../../core/api-client/base-api.service";
import { paymentApiService } from "../api/payment-api.service";
import type { SavedCardDto } from "../schemas/payment-method.schema";
import { paymentQueryKeys } from "./payment-cache";

/**
 * Gets the signed-in user's saved cards. `isPending` until the answer arrives, so the screen
 * shows its skeleton (no `placeholderData` on purpose). The list comes from our server, which
 * asks Stripe: it is the truth, never the redirect after adding a card.
 */
export function useGetSavedCardList() {
  return useQuery<SavedCardDto[], ApiError>({
    queryKey: paymentQueryKeys.savedCards,
    queryFn: () => paymentApiService.listSavedCards(),
    retry: false,
  });
}
