import type { QueryClient } from "@tanstack/react-query";

/** One place for the keys, so a change to a fee reloads the screen that shows them. */
export const paymentQueryKeys = {
  all: ["payments"] as const,
  platformFees: ["payments", "platform-fees"] as const,
  currentPlatformFee: ["payments", "current-platform-fee"] as const,
  myPayoutAccount: ["payments", "my-payout-account"] as const,
  adminPayoutAccounts: ["payments", "admin-payout-accounts"] as const,
  savedCards: ["payments", "saved-cards"] as const,
};

/** The fee in force and the history both change with any add or cancel: reload them. */
export function reloadPlatformFees(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    queryKey: paymentQueryKeys.platformFees,
  });
}
