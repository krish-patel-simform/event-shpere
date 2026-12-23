import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";

/**
 * Renders inside a fresh React Query client that never retries. The Earnings frame holds the
 * "Open Stripe dashboard" button, which makes its request through React Query, so every Earnings
 * view needs a client above it, even when the view itself reads no live data.
 */
export function renderWithClient(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}
