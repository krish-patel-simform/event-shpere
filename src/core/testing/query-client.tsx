import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement, ReactNode } from "react";

/**
 * Test support, imported by tests only (never by app code).
 *
 * A wrapper that gives a hook (`renderHook(..., { wrapper })`) its own fresh React Query client, so
 * no test sees another test's cache. The client keeps React Query's defaults: the hook under test
 * sets its own retry rule, and that rule is what the test checks.
 */
export function createQueryWrapper() {
  const queryClient = new QueryClient();
  return function QueryWrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
}

/**
 * Renders a screen inside a fresh React Query client that never retries, so a failed read shows its
 * error state at once instead of after React Query's retries.
 */
export function renderWithQuery(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  );
}
