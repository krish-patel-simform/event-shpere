"use client";

import { useEffect, useState } from "react";
import {
  onlySavedEvents,
  parseRecentEvents,
  recentEventPath,
  RECENT_EVENTS_KEY,
  type RecentEvent,
} from "./recently-viewed";

/**
 * The events the user opened lately that open without a connection. Shown on the /offline page,
 * where "browse events" alone would leave someone guessing which pages are saved.
 *
 * Renders nothing until it has checked, and nothing when there is nothing to offer: a heading over
 * an empty list would only be noise. The page that shows this is static (the server cannot know
 * the list), so the list is read in the browser, after the first render.
 */
export function RecentlyViewedEvents() {
  const [events, setEvents] = useState<RecentEvent[]>([]);

  useEffect(() => {
    let stopped = false;
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(RECENT_EVENTS_KEY);
    } catch {
      // Storage blocked: no list.
    }
    void onlySavedEvents(parseRecentEvents(stored)).then((saved) => {
      if (!stopped) setEvents(saved);
    });
    return () => {
      stopped = true;
    };
  }, []);

  if (events.length === 0) return null;

  return (
    <nav aria-labelledby="recently-viewed-title" className="mt-8 text-left">
      <h2 id="recently-viewed-title" className="text-sm font-semibold">
        Recently viewed, available offline
      </h2>
      <ul className="mt-2 divide-y divide-line rounded-md border border-line bg-surface">
        {events.map((event) => (
          <li key={event.slug}>
            {/* A plain <a>, for the reason given in app/offline/page.tsx. */}
            { }
            <a
              href={recentEventPath(event.slug)}
              className="block px-3 py-2 text-sm font-medium text-link hover:bg-surface-subtle"
            >
              {event.title}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
