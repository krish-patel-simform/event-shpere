"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { shouldRetryQuery } from "./retry-policy";

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
        // Which failures are retried: see shouldRetryQuery.
        retry: shouldRetryQuery,
      },
      // A mutation (login, set password) must never be silently sent twice.
      mutations: { retry: false },
    },
  });
}

/** One QueryClient per browser tab (useState), so the cache survives re-renders. */
export function QueryProvider({ children }: { children: ReactNode }) {
  const [queryClient] = useState(makeQueryClient);
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}
