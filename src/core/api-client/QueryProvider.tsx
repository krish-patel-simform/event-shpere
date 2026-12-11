"use client";

import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { shouldRetryQuery } from "./retry-policy";

/**
 * React Query starts as "online" and only changes when the browser fires an `online` or `offline`
 * event. A page opened while offline (a reload, or the service worker's fallback) gets no such
 * event, so React Query would think it is online: its requests would fail instead of pausing, and
 * the later `online` event would change nothing (online to online), so nothing would be refetched
 * when the connection came back. Starting from the browser's own flag fixes both.
 *
 * Done when the client is made, not in an effect: effects of the children (the queries) run before
 * the effects of this component, so they would already have asked.
 */
function syncOnlineState() {
  if (typeof navigator !== "undefined") {
    onlineManager.setOnline(navigator.onLine);
  }
}

function makeQueryClient() {
  syncOnlineState();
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
