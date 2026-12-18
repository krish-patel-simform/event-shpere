import type { QueryClient } from "@tanstack/react-query";

/** One place for the keys of the push card. A separate root from the notification list's. */
export const pushQueryKeys = {
  all: ["push"] as const,
  /** Whether push works on this server, and the person's devices (from the API). */
  status: ["push", "status"] as const,
  /** What THIS browser says: permission, subscription (read from the browser, not the API). */
  browser: ["push", "browser"] as const,
};

/** After enabling or removing a device: the device list and this browser's state are read again. */
export function invalidatePush(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: pushQueryKeys.all });
}
