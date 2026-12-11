import type { Metadata } from "next";
import { OfflineState } from "@/src/core/network/OfflineState";
import { RecentlyViewedEvents } from "@/src/core/pwa/RecentlyViewedEvents";
import { buttonStyles } from "@/src/core/ui";

export const metadata: Metadata = { title: "You're offline" };

// The service worker (app/sw.ts) shows this page when a navigation fails because there is no
// connection. It is precached, so it opens offline. It is outside the (app) group on purpose: no
// signed-in shell, no /api/auth/me request (that would fail offline too).
//
// The message is OfflineState, the same one OfflineGuard shows in place of a page that cannot load
// its data, so the two never say different things. This page adds the one way out: the link to the
// event list (a saved page, if the user has opened it). It is a plain <a>, not next/link, on
// purpose. The worker shows this page at the address the user asked for, so the app's router does
// not know where it is: a <Link> would first try an in-app navigation, which asks for page data
// and fails offline, and only then fall back to loading the page. A plain <a> goes straight to ONE
// page load, with nothing failing first (and no prefetch requests for it either).
//
// Under the message, the events the user opened lately that really are saved (RecentlyViewedEvents).
// It reads the browser's storage, so it appears after the first render and only when there is
// something to list; with nothing saved the page is exactly the message and the one link.
export default function OfflinePage() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-4">
      <OfflineState
        action={
          // eslint-disable-next-line @next/next/no-html-link-for-pages -- see the comment above
          <a href="/events" className={buttonStyles({ variant: "secondary" })}>
            Browse events
          </a>
        }
      />
      <div className="w-full max-w-md">
        <RecentlyViewedEvents />
      </div>
    </main>
  );
}
