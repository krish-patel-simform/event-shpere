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
      mutations: {
        // A mutation (login, set password) must never be silently sent twice.
        retry: false,
        // Never queued: by default a mutation clicked offline is PAUSED and sent when the
        // connection returns, so a seat could be booked or a ticket cancelled minutes later, with
        // nobody watching. Sent at once, it fails at once with a network error the page shows.
        networkMode: "always",
      },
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
