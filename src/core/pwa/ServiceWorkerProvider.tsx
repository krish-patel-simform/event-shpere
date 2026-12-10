"use client";

import { SerwistProvider } from "@serwist/next/react";
import type { ReactNode } from "react";

/**
 * Registers the service worker (public/sw.js, built from app/sw.ts) in the browser.
 *
 * Three settings differ from Serwist's defaults, on purpose:
 * - `disable` outside production: `pnpm dev` has no built sw.js, and a worker caching files while
 *   you edit them is a classic source of "my change does not show up". Test offline with
 *   `pnpm build && pnpm start`.
 * - `reloadOnOnline: false`: the default runs location.reload() every time the connection
 *   returns. We never reload the whole page (it would drop what the user is doing); React Query
 *   refetches on reconnect instead (Phase 5).
 * - `cacheOnNavigation: false`: the default makes the worker cache EVERY page the user visits,
 *   including signed-in ones like payment history. A cache is shared by whoever uses the browser,
 *   so what may be cached is decided only by the rules in app/sw.ts.
 */
export function ServiceWorkerProvider({ children }: { children: ReactNode }) {
  return (
    <SerwistProvider
      swUrl="/sw.js"
      disable={process.env.NODE_ENV !== "production"}
      reloadOnOnline={false}
      cacheOnNavigation={false}
    >
      {children}
    </SerwistProvider>
  );
}
